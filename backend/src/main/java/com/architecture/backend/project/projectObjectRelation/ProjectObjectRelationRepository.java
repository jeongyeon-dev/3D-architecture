package com.architecture.backend.project.projectObjectRelation;

import java.util.List;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface ProjectObjectRelationRepository extends JpaRepository<ProjectObjectRelationEntity, Integer> {
    boolean existsByParentObjectIdAndChildObjectId(
        Integer parentObjectId,
        Integer childObjectId
    );

    List<ProjectObjectRelationEntity> findAllByProjectId(Integer projectId);

    /* 모두 삭제 */
    @Modifying
    @Query("""
        DELETE FROM ProjectObjectRelationEntity relation
        WHERE relation.projectId = :projectId
        AND (
            relation.parentObjectId = :objectId
            OR relation.childObjectId = :childObjectId
        )
    """)
    int deleteAllRelationsOfObject(
        Integer projectId,
        Integer childObjectId
    );

    /* 부모 기준 모든 관계 조회 */
    @Query("""
        SELECT FROM ProjectObjectRelationEntity relation
        WHERE relation.projectId = :projectId
        AND relation.parentObjectId = :parentObjectId
    """)
    List<ProjectObjectRelationEntity> findAllRelationsByParent(Integer projectId, Integer parentObjectId);
} 
