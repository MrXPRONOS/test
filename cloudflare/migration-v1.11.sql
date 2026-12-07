-- V1.11: notes vocales privées sur les tâches, ajout non destructif.
-- À appliquer une fois avant le déploiement du Worker.
ALTER TABLE task_attachments ADD COLUMN voice_context TEXT CHECK(voice_context IS NULL OR voice_context IN ('brief','submission','correction'));
CREATE INDEX IF NOT EXISTS idx_task_voice_context ON task_attachments(task_kind,task_id,voice_context,created_at);