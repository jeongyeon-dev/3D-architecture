package com.architecture.backend.project.projectObjectRelation;

import org.springframework.stereotype.Component;

import com.architecture.backend.project.projectObjectRelation.ProjectObjectRelationDtos.RelationCreateRequest;

import jakarta.transaction.Transactional;
import lombok.RequiredArgsConstructor;

@Component 
@RequiredArgsConstructor 
public class ProjectObjectRelationService {
    
    private final ProjectObjectRelationRepository projectObjectRelationRepository;
    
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
    
    
    
    // 프로젝트의 전체 관계 조회
    // 오브젝트 삭제 시 관계 정리
    // 트랜잭션 경계 관리
}
