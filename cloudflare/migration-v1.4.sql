-- GW Suivi V1.4 — auteur de chaque tâche, sans perdre les tâches existantes.
-- Ne pas attribuer rétrospectivement les anciennes tâches à un auteur imaginaire.
ALTER TABLE tasks ADD COLUMN created_by TEXT REFERENCES people(id);
CREATE INDEX IF NOT EXISTS idx_tasks_creator ON tasks(created_by,created_at DESC);