package com.architecture.backend.project.projectObjectRelation;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Queue;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.architecture.backend.project.projectObject.ProjectObjectEntity;
import com.architecture.backend.project.projectObject.ProjectObjectRepository;
import com.architecture.backend.project.projectObjectRelation.ProjectObjectRelationDtos.ChildRelationResponse;
import com.architecture.backend.project.projectObjectRelation.ProjectObjectRelationDtos.RelationCreateRequest;
import com.architecture.backend.project.projectObjectRelation.ProjectObjectRelationDtos.RelationDeleteRequest;

import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;

@Component 
@RequiredArgsConstructor 
public class ProjectObjectRelationService {
    
    private final ProjectObjectRelationRepository projectObjectRelationRepository;
    private final ProjectObjectRepository projectObjectRepository;
    
    
    /* 부모 - 자식 관계 DB에 저장 */
    @Transactional 
    public void createRelation(RelationCreateRequest request){

        boolean exists = projectObjectRelationRepository.existsByParentObjectIdAndChildObjectId(
                request.parentObjectId(), 
                request.childObjectId()
            );

        /* 중복 방지 */
        if (exists) return;
        
        projectObjectRelationRepository.save(
            new ProjectObjectRelationEntity(
                request.projectId(),
                request.parentObjectId(),
                request.childObjectId(),
                request.relationType()
            )
        );
    }
    

    /* 관계 조회: 해당 프로젝트 전체  */
    public List<ProjectObjectRelationEntity> getAllRelations(Integer projectId){
        return projectObjectRelationRepository.findAllByProjectId(projectId);
    }


    /* 관계 조회: 해당 오브젝트의 자식까지 */
    public List<ChildRelationResponse> getChildRelations(
        Integer projectId, 
        Integer rootObjectId
    ){
        /* 초기 응답 객체 */
        List<ChildRelationResponse> response = new ArrayList<>();

        /* BFS 방식으로 탐색 */
        Queue<Integer> q = new ArrayDeque<>();
        int depth = 0;
        
        q.add(rootObjectId);

        while(!q.isEmpty()){
            int qSize = q.size();
            
            for(int num = 0; num < qSize; num++){
                int parentObjectId = q.poll();

                List<ProjectObjectRelationEntity> relations 
                    = projectObjectRelationRepository.findAllRelationsByParent(
                            projectId, 
                            parentObjectId
                        );

                for(ProjectObjectRelationEntity relation : relations){
                    int childObjectId = relation.getChildObjectId();
                    q.add(childObjectId);

                    /* 응답객체에 넣기 */
                    response.add(new ChildRelationResponse(
                        childObjectId,
                        depth,
                        relation.getRelationType()
                    ));
                }
            }

            depth++;
        }

        return response;
    }
    

    /* objectId로 UUID를 일괄 조회 */
    public List<UUID> getObjectUUIDs(List<ChildRelationResponse> relations){
        List<Integer> objectIds = relations.stream()
                .map(ChildRelationResponse::childObjectId)
                .toList();
        List<ProjectObjectEntity> objects = projectObjectRepository.findAllById(objectIds);  
        
        return objects.stream().map(ProjectObjectEntity::getObjectId).toList();
    }


    /* 관계 삭제 */
    @Transactional 
    public void deleteAllRelatedRelations(RelationDeleteRequest request){
        /* 오브젝트가 child, parent 인 모든 경우 삭제 */
        projectObjectRelationRepository.deleteAllRelationsOfObject(
                request.projectId(), 
                request.childObjectId()
            );  
    }


    // 트랜잭션 경계 관리?
}
