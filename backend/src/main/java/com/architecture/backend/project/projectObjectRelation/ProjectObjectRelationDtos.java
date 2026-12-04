package com.architecture.backend.project.projectObjectRelation;


public final class ProjectObjectRelationDtos {
    private ProjectObjectRelationDtos() {
    
    }

    public record RelationCreateRequest(
        Integer projectId,
        Integer parentObjectId,
        Integer childObjectId,
        String relationType
    ) {
    }
}
