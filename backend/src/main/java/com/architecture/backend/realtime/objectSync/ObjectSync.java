package com.architecture.backend.realtime.objectSync;

import java.time.LocalDateTime;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import io.micrometer.core.instrument.MeterRegistry;

import com.architecture.backend.config.ResourceNotFoundException;
import com.architecture.backend.project.projectObject.ProjectObjectEntity;
import com.architecture.backend.project.projectObject.ProjectObjectRepository;
import com.architecture.backend.project.projectObjectRelation.ProjectObjectRelationDtos.RelationCreateRequest;
import com.architecture.backend.project.projectObjectRelation.ProjectObjectRelationService;
import com.architecture.backend.realtime.objectSync.ObjectDtos.ObjectSyncMessage;
import com.architecture.backend.realtime.objectSync.lock.ObjectLockManager;
import com.architecture.backend.realtime.objectSync.lock.ObjectLockDtos.ObjectLockArguments;

import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;
import tools.jackson.databind.node.ObjectNode;

@Component 
@RequiredArgsConstructor 
public class ObjectSync {
    
    private final ObjectLockManager objectLockManager;
    private final ObjectSessionStore objectSessionStore;
    private final ProjectObjectRepository projectObjectRepository;

    /* 오브젝트 간 관계 정보를 저장하기 위해 */
    private final ProjectObjectRelationService projectObjectRelationService;


    /* DB 왕복 측정하기 */
    private final MeterRegistry meterRegistry;


    /* 테스트 용: DB 영속화 분리를 사용 혹은 안했냐 유무 */
    @Value("${object-sync.persistence-separation-enabled:true}")
    private boolean persistenceSeparationEnabled;


    /** 오브젝트 변형 로직 **/
    /* 오브젝트 변형 시작 */
    public ObjectSyncMessage startManipulation(ObjectSyncMessage syncMessage){
    
        /* 락 획득 실패시 중단. */
        ObjectLockArguments arguments = assembleLockArguments(syncMessage);
        if(!objectLockManager.tryAcquire(arguments)) return null;

        objectSessionStore.putObject(
            syncMessage.projectId(),
            syncMessage.objectId(),
            null
        );

        return syncMessage;
    }


    /* 오브젝트 변형 계속 */
    public ObjectSyncMessage doManipulation(ObjectSyncMessage syncMessage){

        /* 락 없을시 중단. */
        ObjectLockArguments arguments = assembleLockArguments(syncMessage);
        if(!objectLockManager.renewIfOwner(arguments)) return null;

        objectSessionStore.putObject(
            syncMessage.projectId(),
            syncMessage.objectId(),
            syncMessage.data()
        );

        /* 영속화 분리가 꺼진 비교군: 매번 DB 반영 */
        if (!persistenceSeparationEnabled) {
            ProjectObjectEntity targetObject =
                projectObjectRepository
                    .findByProjectIdAndObjectId(
                        syncMessage.projectId(),
                        syncMessage.objectId()
                    )
                    .orElseThrow(() ->
                        new ResourceNotFoundException("해당 객체가 없습니다.")
                    );

            ObjectNode updatedObject = (ObjectNode) targetObject
                    .getObjectData()
                    .deepCopy();

            /* DB에 반영 */
            updatedObject.set("data", syncMessage.data());
            targetObject.update(updatedObject, LocalDateTime.now());
            projectObjectRepository.saveAndFlush(targetObject);

            meterRegistry.counter("object.db.write").increment();
        }

        return syncMessage;
    }

    /* 오브젝트 변형 확정(끝) */
    @Transactional 
    public ObjectSyncMessage confirmManipulation(ObjectSyncMessage syncMessage){
        
        /* 락을 풀기: 애초에 락 없었으면 중단. */
        ObjectLockArguments arguments = assembleLockArguments(syncMessage);
        if (!objectLockManager.isOwner(arguments)) return null;


        /* DB 계층에서 이를 반영한다 */
        ProjectObjectEntity targetObject 
            = projectObjectRepository.findByProjectIdAndObjectId(
                    syncMessage.projectId(), 
                    syncMessage.objectId()
                )
                .orElseThrow(()-> new ResourceNotFoundException("해당 객체가 없습니다."));

        ObjectNode updatedObject = (ObjectNode) targetObject.getObjectData().deepCopy();         
        updatedObject.set("data", syncMessage.data());
        targetObject.update(updatedObject, LocalDateTime.now());
        projectObjectRepository.saveAndFlush(targetObject);       

        /* DB write 측정하기 */
        meterRegistry
            .counter("object.db.write")
            .increment();


        /* 인메모리 계층에서 해당 객체를 지운다 */
        objectSessionStore.deleteObject(syncMessage.projectId(),syncMessage.objectId());

        /* 락 제거하기 */
        objectLockManager.releaseIfOwner(arguments);
        return syncMessage;
    }



    /** 오브젝트 생성 로직 **/
    /* 생성 시작 */
    @Transactional 
    public ObjectSyncMessage startCreateObject(ObjectSyncMessage syncMessage){
        /* 생성 초기라고 해도 락을 획득해야 한다 */
        ObjectLockArguments arguments = assembleLockArguments(syncMessage);
        if(!objectLockManager.tryAcquire(arguments)) return null;
        
        objectSessionStore.putObject(
            syncMessage.projectId(),
            syncMessage.objectId(),
            syncMessage.data()
        );

        return syncMessage;
    }

    /* 생성 중 */
    @Transactional
    public ObjectSyncMessage doCreateObject(ObjectSyncMessage syncMessage){
        /* 락 갱신 */
        ObjectLockArguments arguments = assembleLockArguments(syncMessage);
        if(!objectLockManager.renewIfOwner(arguments)) return null;
        
        objectSessionStore.putObject(
            syncMessage.projectId(),
            syncMessage.objectId(),
            syncMessage.data()
        );

        return syncMessage;
    }

    /* 생성 종료(확정) */
    @Transactional 
    public ObjectSyncMessage endCreateObject(ObjectSyncMessage syncMessage){
        /* DB에 새롭게 저장: 해당 오브젝트 */
        ProjectObjectEntity targetObject = new ProjectObjectEntity(
                syncMessage.projectId(), 
                syncMessage.objectId(), 
                syncMessage.data(), 
                LocalDateTime.now()
            );
        ProjectObjectEntity savedObject = projectObjectRepository.save(targetObject);
        

        /* DB에 새롭게 저장: parent와 관계 */
        if (syncMessage.parentObjectId() != null){

            ProjectObjectEntity parentObject = projectObjectRepository.findByObjectId(
                        syncMessage.parentObjectId()
                    ).orElseThrow();
            
            projectObjectRelationService.createRelation(
                new RelationCreateRequest(
                    syncMessage.projectId(),
                    parentObject.getId(),
                    savedObject.getId(),
                    "NORMAL"
                )              
            );
        }
        
        
        /* 세션에서 지우기 => 락 지우기 */
        ObjectLockArguments arguments = assembleLockArguments(syncMessage);
        objectSessionStore.deleteObject(syncMessage.projectId(),syncMessage.objectId());
        objectLockManager.releaseIfOwner(arguments);

        return syncMessage;
    }



    /** 오브젝트 이동 로직 ... !!!  ... 구현 필요 **/
    /* 이동 시작 */
    public ObjectSyncMessage startMoveObject(ObjectSyncMessage syncMessage){
        /* 락을 획득한다 */
        ObjectLockArguments arguments = assembleLockArguments(syncMessage);
        if(!objectLockManager.tryAcquire(arguments)) return null;

        /* 종속된(해당 오브젝트와 함께 움직여야할) 객체들의 ID를 보내줘야 한다 */
        
        return syncMessage;
    }


    /* 이동 중 */
    public ObjectSyncMessage doMoveObject(ObjectSyncMessage syncMessage){
        return syncMessage;
    }


    /* 이동 종료 */
    public ObjectSyncMessage endMoveObject(ObjectSyncMessage syncMessage){
        /* 마찬가지로 종료 시에는 영속화를 수행한다 */
        ProjectObjectEntity targetObject 
                = projectObjectRepository.findByProjectIdAndObjectId(
                        syncMessage.projectId(), 
                        syncMessage.objectId()
                    )
                    .orElseThrow(()-> new ResourceNotFoundException("해당 객체가 없습니다."));
        
        ObjectNode updatedObject = (ObjectNode) targetObject.getObjectData().deepCopy();         
        updatedObject.set("data", syncMessage.data());
        targetObject.update(updatedObject, LocalDateTime.now());
        projectObjectRepository.saveAndFlush(targetObject);  

        return syncMessage;
    }


    /* argument 객체 만드는 헬퍼 함수 */
    private ObjectLockArguments assembleLockArguments(ObjectSyncMessage message){
        return new ObjectLockArguments(
            message.projectId(),
            message.objectId(),
            message.userId(),
            message.sessionId()            
        );
    }
}
