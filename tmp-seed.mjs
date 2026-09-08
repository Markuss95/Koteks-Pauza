// Builds a database with the OLD (pre-migration) schema + realistic rows.
import { createClient } from '@libsql/client'
const c = createClient({ url: process.env.SEED_URL })
await c.executeMultiple(`
  DROP TABLE IF EXISTS users; DROP TABLE IF EXISTS opt_outs;
  DROP TABLE IF EXISTS payments; DROP TABLE IF EXISTS events;
  DROP TABLE IF EXISTS participation;
  CREATE TABLE users (
    id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'regular', score INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE opt_outs (date TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (date, user_id));
  CREATE TABLE payments (date TEXT PRIMARY KEY, payer_id TEXT NOT NULL, participant_ids TEXT NOT NULL, ts INTEGER NOT NULL);
  CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, type TEXT NOT NULL,
    actor_name TEXT, message TEXT NOT NULL, details TEXT);
`)
const people = [
  ['u_admin', 'admin', 'Admin', 'admin', 0],
  ['u_mkraj', 'mkrajina', 'Marko', 'regular', 2],
  ['u_ljurc', 'ljurcevic', 'Ljubo', 'regular', 1],
  ['u_ipetr', 'ipetric', 'Ivan', 'regular', -1],
]
for (const [id, username, display, role, score] of people) {
  await c.execute({
    sql: 'INSERT INTO users (id, username, password_hash, display_name, role, score) VALUES (?,?,?,?,?,?)',
    args: [id, username, 'x', display, role, score],
  })
}
// A legacy absence: Ivan skipped 2026-09-07.
await c.execute("INSERT INTO opt_outs (date, user_id) VALUES ('2026-09-07', 'u_ipetr')")
await c.execute({
  sql: 'INSERT INTO payments (date, payer_id, participant_ids, ts) VALUES (?,?,?,?)',
  args: ['2026-09-07', 'u_mkraj', JSON.stringify(['u_admin', 'u_mkraj', 'u_ljurc']), Date.now()],
})
console.log('seeded')
