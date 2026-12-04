package com.architecture.backend.project.projectObjectRelation;


import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "project_object_relations")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ProjectObjectRelationEntity {

    @Id 
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "project_id", nullable = false)
    private Integer projectId;

    @Column(name = "parent_object_id", nullable = false)
    private Integer parentObjectId;

    @Column(name = "child_object_id", nullable = false)
    private Integer childObjectId;   

    @Column(name = "relation_type", nullable = false)
    private String relationType;

    /* 생성자 */
    public ProjectObjectRelationEntity(
        Integer projectId,
        Integer parentObjectId,
        Integer childObjectId,
        String relationType
    ) {
        this.projectId = projectId;
        this.parentObjectId = parentObjectId;
        this.childObjectId = childObjectId;
        this.relationType = relationType;
    }
}
