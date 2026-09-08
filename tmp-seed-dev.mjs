// Seeds the LOCAL dev database with a realistic crew so the UI can be checked.
import { init, listUsers, createUser, getUserByUsername } from './server/db.js'
await init()
const want = [
  ['mkrajina', 'Marko', 'regular'],
  ['ljurcevic', 'Ljubo', 'regular'],
  ['ipetric', 'Ivan', 'regular'],
]
for (const [username, displayName, role] of want) {
  if (!(await getUserByUsername(username))) {
    await createUser({ username, password: 'test1234', displayName, role })
  }
}
console.log((await listUsers()).map((u) => `${u.username} default=${u.defaultParticipating}`).join('\n'))
