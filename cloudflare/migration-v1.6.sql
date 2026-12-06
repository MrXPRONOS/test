-- GW Suivi V1.6: responsabilites permanentes, notifications et abonnements Web Push.
-- Migration additive: aucune suppression ni reinitialisation des donnees V1.5.
ALTER TABLE tasks ADD COLUMN assignment_message TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS permanent_tasks (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 130),
 description TEXT NOT NULL DEFAULT '',
 employee_id TEXT NOT NULL REFERENCES people(id),
 created_by TEXT NOT NULL REFERENCES people(id),
 priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high')),
 assignment_message TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused')),
 last_update_at TEXT,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_permanent_assignee ON permanent_tasks(employee_id,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_permanent_creator ON permanent_tasks(created_by,created_at DESC);
CREATE TABLE IF NOT EXISTS permanent_updates (
 id TEXT PRIMARY KEY,
 task_id TEXT NOT NULL REFERENCES permanent_tasks(id),
 author_id TEXT NOT NULL REFERENCES people(id),
 note TEXT NOT NULL CHECK(length(note) BETWEEN 1 AND 2000),
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_permanent_updates ON permanent_updates(task_id,created_at DESC);
CREATE TABLE IF NOT EXISTS notifications (
 id TEXT PRIMARY KEY,
 recipient_id TEXT NOT NULL REFERENCES people(id),
 actor_id TEXT REFERENCES people(id),
 kind TEXT NOT NULL CHECK(kind IN ('task','permanent','incident')),
 resource_id TEXT NOT NULL,
 title TEXT NOT NULL,
 message TEXT NOT NULL DEFAULT '',
 priority TEXT NOT NULL DEFAULT 'high',
 created_at TEXT NOT NULL,
 read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(recipient_id,created_at DESC);
CREATE TABLE IF NOT EXISTS push_subscriptions (
 id TEXT PRIMARY KEY,
 person_id TEXT NOT NULL REFERENCES people(id),
 endpoint TEXT NOT NULL,
 p256dh TEXT NOT NULL,
 auth_secret TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 UNIQUE(person_id,endpoint)
);
CREATE INDEX IF NOT EXISTS idx_push_person ON push_subscriptions(person_id);