import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new DatabaseSync(':memory:');
// Reproduce a V1.3 database with one existing assignment before applying V1.4.
const previous=readFileSync(new URL('./cloudflare/schema.sql',import.meta.url),'utf8').replace(/  created_by TEXT REFERENCES people\(id\),\n/,'').replace('CREATE INDEX IF NOT EXISTS idx_tasks_creator ON tasks(created_by,created_at DESC);\n','');
db.exec(previous);
db.prepare("INSERT INTO people(id,name,email,role) VALUES(?,?,?,?)").run('employee-existing','Employé existant','existing@example.com','employee');
db.prepare("INSERT INTO tasks(id,title,employee_id,due_at,bonus_before) VALUES(?,?,?,?,?)").run('task-old','Tâche existante','employee-existing','2027-02-01T12:00:00.000Z','2027-01-31T12:00:00.000Z');
db.exec(readFileSync(new URL('./cloudflare/migration-v1.4.sql',import.meta.url),'utf8'));
let original=db.prepare('SELECT title,employee_id,created_by FROM tasks WHERE id=?').get('task-old');
assert.deepEqual(Object.values(original),['Tâche existante','employee-existing',null]);
assert(db.prepare('PRAGMA index_list(tasks)').all().some(i=>i.name==='idx_tasks_creator'));
console.log('PASS migration: existing employee/task preserved; created_by nullable; new index present.');
