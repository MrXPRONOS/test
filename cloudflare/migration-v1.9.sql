-- GW Suivi V1.9: fichiers privés intégrés aux tâches, texte exact et consignes.
-- Appliquer UNE SEULE FOIS sur la base existante, avant de déployer le nouveau Worker.
ALTER TABLE tasks ADD COLUMN brief_text TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN instructions TEXT NOT NULL DEFAULT '';
ALTER TABLE permanent_tasks ADD COLUMN brief_text TEXT NOT NULL DEFAULT '';
ALTER TABLE permanent_tasks ADD COLUMN instructions TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS task_attachments (
 id TEXT PRIMARY KEY,
 task_id TEXT NOT NULL,
 task_kind TEXT NOT NULL CHECK(task_kind IN ('task','permanent')),
 filename TEXT NOT NULL,
 mime_type TEXT NOT NULL,
 size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 8388608),
 storage_key TEXT NOT NULL UNIQUE,
 uploader_id TEXT NOT NULL REFERENCES people(id),
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_task_attachments ON task_attachments(task_kind,task_id,created_at);