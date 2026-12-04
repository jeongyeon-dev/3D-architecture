CREATE TABLE IF NOT EXISTS project_object_relations (
    id SERIAL PRIMARY KEY,
    project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    parent_object_id INTEGER NOT NULL REFERENCES project_objects(id) ON DELETE CASCADE,
    child_object_id INTEGER NOT NULL REFERENCES project_objects(id) ON DELETE CASCADE,
    relation_type VARCHAR(25) NOT NULL
);

/* 프로젝트 ID 단위로 인덱스 생성하기 */
CREATE INDEX idx_object_relations_project
    ON project_object_relations(project_id);