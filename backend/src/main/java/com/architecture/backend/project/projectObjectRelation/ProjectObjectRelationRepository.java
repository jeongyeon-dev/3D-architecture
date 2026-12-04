package com.architecture.backend.project.projectObjectRelation;

import org.springframework.data.jpa.repository.JpaRepository;

public interface ProjectObjectRelationRepository extends JpaRepository<ProjectObjectRelationEntity, Integer> {
    boolean existsByParentObjectIdAndChildObjectId(
        Integer parentObjectId,
        Integer childObjectId
    );
} 
