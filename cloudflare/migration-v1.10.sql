-- GW Suivi V1.10 : séparer les références des livrables, sans toucher aux octets des fichiers.
-- Ne pas relancer après application. Les anciens fichiers sont automatiquement des références.
ALTER TABLE task_attachments ADD COLUMN purpose TEXT NOT NULL DEFAULT 'reference' CHECK(purpose IN ('reference','delivery'));
CREATE INDEX IF NOT EXISTS idx_task_attachments_purpose ON task_attachments(task_kind,task_id,purpose,created_at);