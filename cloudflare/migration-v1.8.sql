-- GW Suivi V1.8 : champs personnels (conservation de tous les comptes existants).
-- Ne jamais modifier les rôles, les sessions ni les coordonnées historiques.
ALTER TABLE people ADD COLUMN first_name TEXT;
ALTER TABLE people ADD COLUMN last_name TEXT;
ALTER TABLE people ADD COLUMN username TEXT;
ALTER TABLE people ADD COLUMN gender TEXT CHECK(gender IS NULL OR gender IN ('male','female','other','prefer_not_to_say'));
CREATE UNIQUE INDEX IF NOT EXISTS idx_people_username_unique ON people(username COLLATE NOCASE) WHERE username IS NOT NULL AND username<>'';