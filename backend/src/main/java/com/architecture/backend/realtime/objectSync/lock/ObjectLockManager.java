package com.architecture.backend.realtime.objectSync.lock;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

import com.architecture.backend.project.projectObject.ProjectObjectEntity;
import com.architecture.backend.project.projectObject.ProjectObjectRepository;
import com.architecture.backend.project.projectObjectRelation.ProjectObjectRelationService;
import com.architecture.backend.project.projectObjectRelation.ProjectObjectRelationDtos.ChildRelationResponse;
import com.architecture.backend.realtime.objectSync.lock.ObjectLockDtos.ObjectLockArguments;

import lombok.RequiredArgsConstructor;

@Component 
@RequiredArgsConstructor 
public class ObjectLockManager {
    /* 락 계층 구성을 위한 것들 */
    private final ProjectObjectRelationService projectObjectRelationService;
    private final ProjectObjectRepository projectObjectRepository;

    /* 락을 저장하는 객체 */
    private final Map<ObjectLockKey, ObjectLockState> locks = new ConcurrentHashMap<>();
    private final Object lockMonitor = new Object();



    /* 락 획득 시도하는 함수 */
    public boolean tryAcquire(ObjectLockArguments arguments){
        /* 오브젝트를 조작하는데 필요한 모든 "필요 키"들 */
        List<ObjectLockKey> attemptKeys = getAllChildKeys(arguments);


        /** 락 획득 및 판별하는 단계 **/
        Instant now = Instant.now();

        synchronized (lockMonitor){
            /* 전수 검사 */
            boolean allAvailable = attemptKeys.stream()
                .allMatch(key -> {
                    ObjectLockState state = locks.get(key);

                    return state == null
                        || isExpired(state, now)
                        || isSameOwner(state, arguments);
                });

            if (!allAvailable) return false;


            /* 모두 가능할 때 lock으로 모두 등록 */
            ObjectLockState newState = new ObjectLockState(
                arguments.userId(),
                arguments.sessionId(),
                now.plusSeconds(10)
            );

            for(ObjectLockKey key : attemptKeys){
                locks.put(key, newState);
            }

            return true;
        }
    }



    /* 락 갱신 시도하는 함수 */
    public boolean renewIfOwner(ObjectLockArguments arguments){
        List<ObjectLockKey> attemptKeys = getAllChildKeys(arguments);

        /* 소유주 아닐 경우 => F, 소유주일 경우 => T & 시간 갱신 */
        synchronized (lockMonitor){
            for(ObjectLockKey attemptKey : attemptKeys){
                if(!isOwner(attemptKey, arguments)) return false;
                
                ObjectLockState value = locks.get(attemptKey);
                
                locks.put(
                    attemptKey, 
                    new ObjectLockState(
                        value.editorUserId(),
                        value.sessionId(),
                        Instant.now().plusSeconds(10)
                    )
                );     
            }
            
            return true;
        }
    }



    /* 락을 푸는 함수 */
    public boolean releaseIfOwner(ObjectLockArguments arguments){
        List<ObjectLockKey> attemptKeys = getAllChildKeys(arguments);

        /* 락 제거 */
        synchronized (lockMonitor){
            for(ObjectLockKey attemptKey : attemptKeys){
                if(!isOwner(attemptKey, arguments)) return false;
                
                locks.computeIfPresent(attemptKey, (key, value) ->
                    value.editorUserId().equals(arguments.userId()) ? null : value
                );            
            }
            return true;
        }
    }

    

    /* 락의 소유주인지 확인하는 함수 */
    private boolean isOwner(ObjectLockKey key, ObjectLockArguments arguments){
        ObjectLockState state = locks.get(key);

        return state != null &&
            state.leaseExpiresAt().isAfter(Instant.now()) &&
            isSameOwner(state, arguments);
    }

    public boolean isOwner(ObjectLockArguments arguments) {
        ObjectLockKey key = new ObjectLockKey(
            arguments.projectId(),
            arguments.objectId()
        );

        return isOwner(key, arguments);
    }

    private boolean isSameOwner(
        ObjectLockState state,
        ObjectLockArguments arguments
    ) {
        return Objects.equals(state.editorUserId(), arguments.userId()) &&
            Objects.equals(state.sessionId(), arguments.sessionId());
    }

    /* 락이 만료되었는지 확인하는 함수 */
    private boolean isExpired(
        ObjectLockState state,
        Instant now
    ) {
        return !state.leaseExpiresAt().isAfter(now);
    }

    /* 부모 키를 기준으로 
       필요한 자식 키를 모두 찾고 
       list로 반환하는 함수 */
    private List<ObjectLockKey> getAllChildKeys(ObjectLockArguments arguments){
        List<ObjectLockKey> attemptKeys = new ArrayList<>();
        
        /* root인 부모 키를 list에 추가 */
        ObjectLockKey parentAttemptKey = new ObjectLockKey(
                arguments.projectId(), 
                arguments.objectId()
            );
        attemptKeys.add(parentAttemptKey);


        /* 
         * 해당 root가 DB에 영속화 되어 있으면? => 이미 누군가 생성한 object이므로 child 존재 가능
         * child인 자식 키를 list에 추가 
         */
        Optional<ProjectObjectEntity> parentObject 
            = projectObjectRepository.findByObjectId(arguments.objectId());
        
        if(parentObject.isPresent()){
            /* relation => UUID => childKey 조립 과정 */
            List<ChildRelationResponse> childRelations 
                = projectObjectRelationService.getChildRelations(
                    arguments.projectId(), 
                    parentObject.get().getId()
                ); 
            List<UUID> childObjectUUIDs = projectObjectRelationService.getObjectUUIDs(childRelations);  
            List<ObjectLockKey> childAtteptKeys = childObjectUUIDs.stream()
                    .map(objectUUID -> new ObjectLockKey(
                        arguments.projectId(),
                        objectUUID
                    ))
                    .toList();
             
            /* attemptKeys에 삽입 */
            attemptKeys.addAll(childAtteptKeys);
        }

        return attemptKeys;
    }
}
