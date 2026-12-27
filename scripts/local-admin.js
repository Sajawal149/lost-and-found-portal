import { DatabaseSync } from 'node:sqlite'
import { parseUsername } from '../username.js'
const [file, name] = process.argv.slice(2)
const { username } = parseUsername(name)
if (!file || !username)
  throw Error('Usage: node scripts/local-admin.js data/demo.db "Registered Name"')
const db = new DatabaseSync(file)
const result = db
  .prepare('INSERT OR IGNORE INTO moderators(user_id) SELECT id FROM users WHERE username=?')
  .run(username)
console.log(
  result.changes
    ? 'Granted local review access. Refresh the portal.'
    : 'No change. Check the registered username or existing membership.',
)
db.close()
