-- GW Suivi / Greatness Winner - Cloudflare D1 (SQLite)
-- Dedicated database only. Never place passwords, setup code or access tokens in this file.
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  user_id TEXT UNIQUE,
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
  first_name TEXT,
  last_name TEXT,
  username TEXT,
  gender TEXT CHECK(gender IS NULL OR gender IN ('male','female','other','prefer_not_to_say')),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT,
  role TEXT NOT NULL CHECK(role IN ('admin','employee')),
  is_superadmin INTEGER NOT NULL DEFAULT 0 CHECK(is_superadmin IN (0,1)),
  invite_code TEXT,
  invite_code_hash TEXT,
  invite_expires_at INTEGER,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  iterations INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(user_id);
CREATE TABLE IF NOT EXISTS login_failures (
  email TEXT NOT NULL,
  occurred_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fail_email_time ON login_failures(email,occurred_at);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 130),
  description TEXT NOT NULL DEFAULT '',
  assignment_message TEXT NOT NULL DEFAULT '',
  brief_text TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  employee_id TEXT NOT NULL REFERENCES people(id),
  created_by TEXT REFERENCES people(id),
  due_at TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high')),
  bonus_amount INTEGER NOT NULL DEFAULT 0 CHECK(bonus_amount >= 0),
  bonus_before TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo' CHECK(status IN ('todo','in_progress','submitted','approved','changes_requested')),
  submitted_at TEXT,
  approved_at TEXT,
  bonus_awarded INTEGER NOT NULL DEFAULT 0 CHECK(bonus_awarded >= 0),
  bonus_override INTEGER NOT NULL DEFAULT 0 CHECK(bonus_override IN (0,1)),
  client_submitted_at TEXT,
  employee_note TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tasks_employee ON tasks(employee_id,due_at);
CREATE INDEX IF NOT EXISTS idx_tasks_creator ON tasks(created_by,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_super ON people(is_superadmin) WHERE is_superadmin=1;
CREATE TABLE IF NOT EXISTS admin_invites(id TEXT PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL COLLATE NOCASE,phone TEXT,code_hash TEXT NOT NULL,created_by TEXT NOT NULL,expires_at INTEGER NOT NULL,created_at TEXT NOT NULL,consumed_at TEXT);
CREATE INDEX IF NOT EXISTS idx_invite_email ON admin_invites(email,code_hash,expires_at);
CREATE TABLE IF NOT EXISTS ops_events(id TEXT PRIMARY KEY,kind TEXT NOT NULL,action TEXT NOT NULL,actor_id TEXT NOT NULL DEFAULT '',detail TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_events_time ON ops_events(created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_people_phone_unique ON people(phone) WHERE phone IS NOT NULL AND phone<>'';
CREATE UNIQUE INDEX IF NOT EXISTS idx_accounts_phone_unique ON accounts(phone) WHERE phone IS NOT NULL AND phone<>'';
CREATE INDEX IF NOT EXISTS idx_admin_invite_token ON admin_invites(code_hash,expires_at);
CREATE INDEX IF NOT EXISTS idx_people_invite_token ON people(invite_code_hash,invite_expires_at);
CREATE INDEX IF NOT EXISTS idx_admin_invites_phone ON admin_invites(phone,expires_at);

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

-- GW Suivi V1.6 : suivi continu et boîte de réception.
CREATE TABLE IF NOT EXISTS permanent_tasks (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 130),
 description TEXT NOT NULL DEFAULT '',
 employee_id TEXT NOT NULL REFERENCES people(id),
 created_by TEXT NOT NULL REFERENCES people(id),
 priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high')),
 assignment_message TEXT NOT NULL DEFAULT '',
 brief_text TEXT NOT NULL DEFAULT '',
 instructions TEXT NOT NULL DEFAULT '',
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

CREATE UNIQUE INDEX IF NOT EXISTS idx_people_username_unique ON people(username COLLATE NOCASE) WHERE username IS NOT NULL AND username<>'';

-- V1.9 : nouvelle base uniquement.
-- GW Suivi V1.9: fichiers privés intégrés aux tâches, texte exact et consignes.
-- Appliquer UNE SEULE FOIS sur la base existante, avant de déployer le nouveau Worker.
CREATE TABLE IF NOT EXISTS task_attachments (
 id TEXT PRIMARY KEY,
 task_id TEXT NOT NULL,
 task_kind TEXT NOT NULL CHECK(task_kind IN ('task','permanent')),
 filename TEXT NOT NULL,
 mime_type TEXT NOT NULL,
 size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 8388608),
 storage_key TEXT NOT NULL UNIQUE,
 uploader_id TEXT NOT NULL REFERENCES people(id),
 created_at TEXT NOT NULL,
 purpose TEXT NOT NULL DEFAULT 'reference' CHECK(purpose IN ('reference','delivery')),
 voice_context TEXT CHECK(voice_context IS NULL OR voice_context IN ('brief','submission','correction'))
);
CREATE INDEX IF NOT EXISTS idx_task_attachments ON task_attachments(task_kind,task_id,created_at);
CREATE INDEX IF NOT EXISTS idx_task_attachments_purpose ON task_attachments(task_kind,task_id,purpose,created_at);