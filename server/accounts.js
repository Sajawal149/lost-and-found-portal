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

export function accounts(app, db) {
  db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, salt TEXT, hash BLOB);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user INTEGER REFERENCES users, expires INTEGER);`)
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
        'SELECT id,username, username IS NOT NULL AND EXISTS(SELECT 1 FROM moderators WHERE user_id=users.id) AS admin FROM users JOIN sessions ON user=id WHERE token=? AND expires>?',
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
      const { username, error } = parseUsername(req.body?.username)
      check(!error, error)
      const password = req.body.password
      check(
        typeof password === 'string' && password.length >= 8 && password.length <= 128,
        'Use an 8–128 character password.',
      )
      if (action === 'register') {
        check(!req.user?.username, 'Sign out first.')
        const salt = random(),
          hash = await derive(password, salt, 64)
        const id = req.identify()
        check(
          db
            .prepare(
              'UPDATE OR IGNORE users SET username=?,salt=?,hash=? WHERE id=? AND username IS NULL',
            )
            .run(username, salt, hash, id).changes,
          'Username unavailable.',
          409,
        )
        end()
        start(res, id)
      } else {
        const user = db.prepare('SELECT * FROM users WHERE username=?').get(username)
        const hash = await derive(password, user?.salt || random(), 64)
        check(user && timingSafeEqual(user.hash, hash), 'Incorrect username or password.', 401)
        end()
        start(res, user.id)
      }
      res.json({})
    },
  )
}
