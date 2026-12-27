import { parseUsername } from '../username.js'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { rateLimit } from 'express-rate-limit'

const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const ttl = 90 * 86400 * 1000
export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status })
}
export function field(data, key, min, max) {
  const value = data?.[key]
  check(
    typeof value === 'string' && value.trim().length >= min && value.trim().length <= max,
    `Enter ${min}–${max} characters for ${key}.`,
  )
  return value.trim()
}

// The plaintext code leaves the server only in the response that creates it.
export async function prepareAuth(body, loadCredentials) {
  const { action, password } = body || {}
  check(['login', 'register', 'rotate', 'reset'].includes(action), 'Unknown action.')
  const { username, error } = parseUsername(body.username)
  check(!error, error)
  check(
    typeof password === 'string' && password.length >= 8 && password.length <= 128,
    'Use an 8–128 character password.',
  )
  let codeDigest
  if (action === 'reset') {
    const code = typeof body.code === 'string' ? body.code.replace(/[\s-]/g, '').toLowerCase() : ''
    check(/^[a-f0-9]{32}$/.test(code), 'Invalid username or recovery code.')
    codeDigest = digest(code)
  }
  const verify = action === 'login' || action === 'rotate'
  const credentials = verify ? await loadCredentials(username) : null
  const salt = credentials?.salt || random()
  const hash = await derive(password, salt, 64)
  if (verify) {
    check(credentials?.hash && timingSafeEqual(Buffer.from(credentials.hash,'hex'), hash),
      'Incorrect username or password.', 401)
  }
  const secret = action === 'login' ? null : randomBytes(16).toString('hex')
  return {
    username, salt, hash, codeDigest,
    newDigest: secret ? digest(secret) : undefined,
    recoveryCode: secret?.toUpperCase().match(/.{4}/g).join('-'),
  }
}

export function accounts(app, db) {
  db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, salt TEXT, hash BLOB);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user INTEGER REFERENCES users, expires INTEGER);`)
  if (!db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'recovery_digest')) {
    db.exec('ALTER TABLE users ADD COLUMN recovery_digest TEXT')
  }
  db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
  function start(res, id) {
    const token = random()
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), id, Date.now() + ttl)
    res.cookie('campus', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.SECURE_COOKIE === '1',
      maxAge: ttl,
    })
  }
  app.use('/api', (req, res, next) => {
    const token = req.headers.cookie?.match(/(?:^|; *)campus=([a-f0-9]{64})/)?.[1]
    req.token = digest(token || '')
    req.user = db
      .prepare(
        'SELECT id,username,recovery_digest IS NOT NULL AS hasRecovery, username IS NOT NULL AND EXISTS(SELECT 1 FROM moderators WHERE user_id=users.id) AS admin FROM users JOIN sessions ON user=id WHERE token=? AND expires>?',
      )
      .get(req.token, Date.now())
    req.identify = () => {
      if (!req.user) {
        const id = db.prepare('INSERT INTO users DEFAULT VALUES').run().lastInsertRowid
        start(res, id)
        req.user = { id }
      }
      return req.user.id
    }
    next()
  })
  app.post(
    '/api/auth',
    rateLimit({ windowMs: 60000, limit: 12, message: { error: 'Try again in a minute.' } }),
    async (req, res) => {
      const action = req.body?.action
      const end = () => db.prepare('DELETE FROM sessions WHERE token=?').run(req.token)
      if (action === 'logout') {
        end()
        res.clearCookie('campus')
        return res.json({})
      }
      const { username, salt, hash, codeDigest, newDigest, recoveryCode } = await prepareAuth(
        req.body, name => db.prepare('SELECT salt,hash FROM users WHERE username=?').get(name),
      )
      if (action === 'reset') {
        db.exec('BEGIN IMMEDIATE')
        try {
          const owner = db.prepare(
            'UPDATE users SET salt=?,hash=?,recovery_digest=? WHERE username=? AND recovery_digest=? RETURNING id',
          ).get(salt,hash,newDigest,username,codeDigest)
          check(owner, 'Invalid username or recovery code.')
          db.prepare('DELETE FROM sessions WHERE user=?').run(owner.id)
          db.exec('COMMIT')
        } catch (error) {
          db.exec('ROLLBACK')
          throw error
        }
      } else if (action === 'rotate') {
        check(db.prepare(
          'UPDATE users SET recovery_digest=? WHERE username=? AND hash=? AND id IN (SELECT user FROM sessions WHERE token=? AND expires>?)',
        ).run(newDigest,username,hash,req.token,Date.now()).changes, 'Please sign in again.',401)
      } else if (action === 'register') {
        check(!req.user?.username, 'Sign out first.')
        const id = req.identify()
        check(
          db.prepare(
            'UPDATE OR IGNORE users SET username=?,salt=?,hash=?,recovery_digest=? WHERE id=? AND username IS NULL',
          ).run(username, salt, hash, newDigest, id).changes,
          'Username unavailable.',
          409,
        )
        end()
        start(res, id)
      } else {
        // The password may have changed while scrypt was running.
        const user = db.prepare('SELECT id FROM users WHERE username=? AND hash=?').get(username,hash)
        check(user, 'Incorrect username or password.',401)
        end()
        start(res, user.id)
      }
      res.json({recoveryCode})
    },
  )
}
