import {
  init, listUsers, getParticipation, setParticipation,
  recordPayment, undoPayment, getUserByUsername, updateUser, createUser,
} from './server/db.js'
import { createClient } from '@libsql/client'

const url = process.env.TURSO_DATABASE_URL
const raw = createClient({ url })
const show = async (label) => {
  const users = await listUsers()
  console.log(label, users.map((u) => `${u.username}:${u.defaultParticipating ? 'IN' : 'OUT'}`).join(' '))
}

await init()

console.log('tables:', (await raw.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")).rows.map(r => r.name).join(', '))
await show('after migrate  ')
console.log('participation :', JSON.stringify(await getParticipation()))

// The client-side selector, applied to the same wire payload.
const isParticipating = (state, d, u) => state.participation?.[d]?.[u.id] ?? u.defaultParticipating !== false
const snapshot = async (d) => {
  const state = { users: await listUsers(), participation: await getParticipation() }
  return state.users.filter((u) => isParticipating(state, d, u)).map((u) => u.username).join(',')
}

console.log('\n-- legacy day 2026-09-07 (Ivan opted out back then)')
console.log('  in:', await snapshot('2026-09-07'))

console.log('\n-- fresh day 2026-09-08')
console.log('  in:', await snapshot('2026-09-08'), '  <- ljurcevic must be absent')

console.log('\n-- Ljubo opts in for 2026-09-08')
await setParticipation('2026-09-08', 'u_ljurc', true)
console.log('  in:', await snapshot('2026-09-08'))
console.log('  rows:', JSON.stringify((await raw.execute('SELECT * FROM participation')).rows.map(r => ({...r}))))

console.log('\n-- Ljubo opts back out (override should be deleted, not stored)')
await setParticipation('2026-09-08', 'u_ljurc', false)
console.log('  in:', await snapshot('2026-09-08'))
console.log('  rows for that day:', JSON.stringify((await raw.execute("SELECT * FROM participation WHERE date='2026-09-08'")).rows.map(r => ({...r}))))

console.log('\n-- payment on 2026-09-08 must exclude Ljubo')
await setParticipation('2026-09-08', 'u_ipetr', false)
const p = await recordPayment('2026-09-08', 'u_mkraj')
console.log('  participants:', p.participantIds.join(','))
await show('  scores kept  ')
console.log('  scores:', (await listUsers()).map(u => `${u.username}=${u.score}`).join(' '))
await undoPayment('2026-09-08')
console.log('  after undo :', (await listUsers()).map(u => `${u.username}=${u.score}`).join(' '))

console.log('\n-- payer who is out is rejected')
await setParticipation('2026-09-09', 'u_ipetr', false)
try { await recordPayment('2026-09-09', 'u_ipetr'); console.log('  BUG: accepted') }
catch (e) { console.log('  rejected:', e.message) }

console.log('\n-- admin flips the default back on for ljurcevic')
await updateUser('u_ljurc', { defaultParticipating: true })
await show('  ')
console.log('  in 2026-09-10:', await snapshot('2026-09-10'))
await updateUser('u_ljurc', { defaultParticipating: false })

console.log('\n-- rename must not clobber the default')
await updateUser('u_ljurc', { displayName: 'Ljubo J.' })
await show('  ')

console.log('\n-- new user defaults to IN; explicit false honoured')
await createUser({ username: 'novi', password: 'p', displayName: 'Novi', role: 'regular' })
await createUser({ username: 'rijetki', password: 'p', displayName: 'Rijetki', role: 'regular', defaultParticipating: false })
await show('  ')

console.log('\n-- second init() is a no-op (idempotent migration)')
await init()
await show('  ')
console.log('participation :', JSON.stringify(await getParticipation()))
