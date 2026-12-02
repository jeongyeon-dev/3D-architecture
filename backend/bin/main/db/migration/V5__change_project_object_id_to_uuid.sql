ALTER TABLE project_objects
    ADD COLUMN object_uuid UUID;

UPDATE project_objects
SET object_uuid = gen_random_uuid();

UPDATE project_objects
SET object_data = jsonb_set(
    object_data::jsonb,
    '{id}',
    to_jsonb(object_uuid::text),
    true
)::json;

ALTER TABLE project_objects
    DROP CONSTRAINT uq_project_objects_project_object;

ALTER TABLE project_objects
    DROP COLUMN object_id;

ALTER TABLE project_objects
    RENAME COLUMN object_uuid TO object_id;

ALTER TABLE project_objects
    ALTER COLUMN object_id SET NOT NULL;

ALTER TABLE project_objects
    ADD CONSTRAINT uq_project_objects_project_object
    UNIQUE (project_id, object_id);
