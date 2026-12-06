import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new DatabaseSync(':memory:');
const complete=readFileSync(new URL('cloudflare/schema.sql',import.meta.url),'utf8');
// Reconstitue le schéma juste avant V1.8, sans dépendre d'un autre dossier.
const old=complete.replace('  first_name TEXT,\n  last_name TEXT,\n  username TEXT,\n  gender TEXT CHECK(gender IS NULL OR gender IN (\'male\',\'female\',\'other\',\'prefer_not_to_say\')),\n','')
 .replace("CREATE UNIQUE INDEX IF NOT EXISTS idx_people_username_unique ON people(username COLLATE NOCASE) WHERE username IS NOT NULL AND username<>'';\n",'');
db.exec(old);
db.prepare('INSERT INTO people(id,name,email,role) VALUES(?,?,?,?)').run('1','Dossah Example','first@example.org','employee');
db.prepare('INSERT INTO people(id,name,email,role) VALUES(?,?,?,?)').run('2','Alice Second','other@example.org','admin');
db.exec(readFileSync(new URL('cloudflare/migration-v1.8.sql',import.meta.url),'utf8'));
assert.equal(db.prepare('SELECT name FROM people WHERE id=?').get('1').name,'Dossah Example');
const row=db.prepare('SELECT first_name,last_name,username,gender FROM people WHERE id=?').get('1');assert.deepEqual(Object.values(row),[null,null,null,null]);
db.prepare("UPDATE people SET first_name='Dossah', last_name='Example', username='Ruben_GW', gender='prefer_not_to_say' WHERE id='1'").run();
assert.throws(()=>db.prepare("UPDATE people SET username='rUbEn_gW' WHERE id='2'").run(),/UNIQUE constraint failed/);
assert.throws(()=>db.prepare("UPDATE people SET gender='invalid' WHERE id='2'").run(),/CHECK constraint failed/);
assert.equal(db.prepare('SELECT count(*) AS n FROM people').get().n,2);
console.log('PASS V1.8 migration: existing names/roles preserved, optional fields and case-insensitive unique username.');