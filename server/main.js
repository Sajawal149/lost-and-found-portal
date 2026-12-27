import { moderation, reviewQueue } from './moderation.js'
import { impact } from './impact.js'
import { claims, requests } from './claims.js'
import { reports, listings } from './items.js'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { accounts } from './accounts.js'

const dev = process.argv.includes('--dev')
const app = express()
mkdirSync('data', { recursive: true })
const db = new DatabaseSync(process.env.DB_FILE || (dev ? 'data/demo.db' : 'data/portal.db'))
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;')
app.disable('x-powered-by')
app.use('/api', (req, res, next) => {
  res.set({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
  })
  if (req.method !== 'GET' && req.get('X-Portal') !== '1') return res.sendStatus(403)
  next()
})
app.use(
  '/api',
  rateLimit({
    windowMs: 60000,
    limit: 80,
    skip: (req) => req.method === 'GET',
    message: { error: 'Too many requests. Try again in a minute.' },
  }),
)
app.use('/api', express.json({ limit: '2mb' }))
accounts(app, db)
reports(app, db)
claims(app, db)
moderation(app, db)
if (dev) (await import('./demo.js')).seed(db)
app.get('/api/portal', (req, res) => {
  const user = req.user?.id || -1
  res.json({
    now: Date.now(),
    demo: dev,
    stats: impact(db),
    username: req.user?.username,
    admin: !!req.user?.admin,
    hasRecovery: !!req.user?.hasRecovery,
    queue: reviewQueue(db, req.user?.admin),
    items: listings(db, user),
    claims: requests(db, user),
  })
})
app.use('/api', (req, res) => res.status(404).json({ error: 'Page not found.' }))
app.use('/api', (err, req, res, _next) => {
  if (!err.status) console.error(err)
  res.status(err.status || 500).json({
    error:
      err.status === 413
        ? 'Image too large.'
        : err.status
          ? err.message
          : 'Something went wrong. Please try again.',
  })
})
if (dev) {
  const { createServer } = await import('vite')
  const vite = await createServer({
    server: {
      middlewareMode: true,
      fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/data/**', '**/*.db*'] },
    },
  })
  app.use(vite.middlewares)
} else app.use(express.static('dist'))
const server = app.listen(Number(process.env.PORT || 5173), process.env.HOST || '127.0.0.1', () =>
  console.log('CampusFind ready', server.address().port),
)
