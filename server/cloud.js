import { decision } from './moderation.js'
import { parseUsername } from '../username.js'
// Express entry point for the Vercel Function. Never open a filesystem database here.
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { check, field } from './accounts.js'
import { contactInfo, validateReport } from './items.js'

const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const digest = (value) => createHash('sha256').update(value).digest('hex')
const production = process.env.VERCEL_ENV === 'production'
const endpoint = production ? 'campusfind_api' : 'campus_preview_api'
const app = express()
app.disable('x-powered-by')
if (process.env.VERCEL) app.set('trust proxy', 1)
app.use((req, res, next) => {
  res.set({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  if (req.method !== 'GET' && (req.get('X-Portal') !== '1' || !req.is('application/json')))
    return res.status(403).json({ error: 'Invalid request.' })
  next()
})
app.use(
  rateLimit({
    windowMs: 60000,
    limit: 80,
    skip: (req) => req.method === 'GET',
    message: { error: 'Too many requests. Try again in a minute.' },
  }),
)
app.use(express.json({ limit: '2mb' }))

async function call(op, p) {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, CAMPUS_KEY } = process.env
  check(
    SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && CAMPUS_KEY,
    'Portal configuration is incomplete.',
    503,
  )
  const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/' + endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'x-campus-key': CAMPUS_KEY,
    },
    body: JSON.stringify({ op, p }),
    signal: AbortSignal.timeout(15000),
    redirect: 'error',
  })
  const result = await response.json()
  if (!response.ok) {
    if (/^PT(400|401|403|404|409|503)$/.test(result.code))
      check(false, result.message, response.status)
    console.error('Database request failed', op, response.status, result.code)
    check(false, 'Database unavailable. Please retry.', 503)
  }
  return result
}

app.use((req, res, next) => {
  const token = digest(req.headers.cookie?.match(/(?:^|; *)campus=([a-f0-9]{64})/)?.[1] || '')
  req.run = async (op, fields = {}) => {
    const nextToken = random()
    const { rotated, ...result } = await call(op, {
      ...fields,
      token,
      nextToken: digest(nextToken),
    })
    if (rotated)
      res.cookie('campus', nextToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: !!process.env.VERCEL,
        maxAge: 90 * 86400000,
      })
    return result
  }
  next()
})
app.param('id', (req, res, next, id) => {
  check(/^[1-9]\d{0,14}$/.test(id), 'Invalid ID.')
  next()
})
app.get('/api/portal', async (req, res) => res.json(await req.run('portal')))
app.get('/api/photo/:id', async (req, res) => {
  const { photo } = await req.run('photo', { id: req.params.id })
  res.type('webp').send(Buffer.from(photo, 'base64'))
})
app.post('/api/items', async (req, res) => {
  const { values, photo } = await validateReport(req.body)
  const [type, title, category, location, day, description, feature, name, email] = values
  res.json(
    await req.run('items', {
      type,
      title,
      category,
      location,
      day,
      description,
      feature,
      name,
      email,
      photo: photo?.toString('base64'),
    }),
  )
})
app.post('/api/save/:id', async (req, res) =>
  res.json(await req.run('save', { id: req.params.id, saved: !!req.body.saved })),
)
app.post('/api/withdraw/:id', async (req, res) =>
  res.json(await req.run('withdraw', { id: req.params.id })),
)
app.post('/api/claims/:id', async (req, res) => {
  const [name, email] = contactInfo(req.body)
  res.json(
    await req.run('claims', {
      id: req.params.id,
      name,
      email,
      proof: field(req.body, 'proof', 8, 400),
    }),
  )
})
app.post('/api/moderate/:id', async (req, res) => {
  res.json(await req.run('moderate', { id: req.params.id, ...decision(req.body) }))
})
app.post('/api/review/:id', async (req, res) => {
  const action = field(req.body, 'action', 6, 7)
  check(['approve', 'decline', 'cancel', 'return'].includes(action), 'Unknown action.')
  const pickup = action === 'approve' ? field(req.body, 'pickup', 5, 240) : null
  res.json(await req.run('review', { id: req.params.id, action, pickup }))
})
app.post(
  '/api/auth',
  rateLimit({ windowMs: 60000, limit: 12, message: { error: 'Try again in a minute.' } }),
  async (req, res) => {
    const action = req.body?.action
    if (action === 'logout') {
      await req.run('logout')
      res.clearCookie('campus')
      return res.json({})
    }
    check(action === 'register' || action === 'login', 'Unknown action.')
    const { username, error } = parseUsername(req.body?.username)
    check(!error, error)
    const password = req.body.password
    check(
      typeof password === 'string' && password.length >= 8 && password.length <= 128,
      'Use an 8–128 character password.',
    )
    const credentials = action === 'login' ? await req.run('credentials', { username }) : {}
    const salt = credentials.salt || random()
    const hash = await derive(password, salt, 64)
    if (action === 'login')
      check(
        credentials.hash && timingSafeEqual(Buffer.from(credentials.hash, 'hex'), hash),
        'Incorrect username or password.',
        401,
      )
    res.json(await req.run(action, { username, salt, hash: hash.toString('hex') }))
  },
)
app.use('/api', (req, res) => res.status(404).json({ error: 'Page not found.' }))
app.use((err, req, res, _next) => {
  const status = err.status || 503
  if (!err.status) console.error('Portal error', err.name, err.cause?.code)
  res.status(status).json({
    error:
      err.type === 'entity.too.large'
        ? 'Image too large.'
        : err.type === 'entity.parse.failed'
          ? 'Invalid request.'
          : err.status
            ? err.message
            : 'Please retry in a moment.',
  })
})
export default app
