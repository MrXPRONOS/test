-- GW Suivi V1.5 : suivi collaboratif des incidents, sans suppression de données.
-- Chaque signalement est privé : auteur, personne concernée et administrateurs.
CREATE TABLE IF NOT EXISTS incidents (
 id TEXT PRIMARY KEY,
 reporter_id TEXT NOT NULL REFERENCES people(id),
 target_id TEXT NOT NULL REFERENCES people(id),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 130),
 description TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('tasks','communication','procedure','quality','other')),
 occurrence_count INTEGER NOT NULL DEFAULT 1 CHECK(occurrence_count BETWEEN 1 AND 99),
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','resolved')),
 response_note TEXT NOT NULL DEFAULT '',
 prevention_plan TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_incidents_target ON incidents(target_id,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_reporter ON incidents(reporter_id,created_at DESC);