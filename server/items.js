import sharp from 'sharp'
import { categories } from '../categories.js'
import { check, field } from './accounts.js'

export function contactInfo(data) {
  const name = field(data, 'name', 2, 60)
  const email = field(data, 'email', 5, 150)
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email.')
  return [name, email]
}

export function reports(app, db) {
  db.exec(`CREATE TABLE IF NOT EXISTS items(
 id INTEGER PRIMARY KEY, owner INTEGER REFERENCES users, type TEXT, title TEXT, category TEXT,
 location TEXT, day TEXT, description TEXT, feature TEXT, name TEXT, email TEXT, photo BLOB,
 created INTEGER, status TEXT DEFAULT 'Open', returned INTEGER, sample INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS saved(user INTEGER REFERENCES users,item INTEGER REFERENCES items,PRIMARY KEY(user,item));`)
  app.post('/api/items', async (req, res) => {
    const data = req.body
    const { values, photo } = await validateReport(data)
    const id = db
      .prepare(
        'INSERT INTO items(owner,type,title,category,location,day,description,feature,name,email,photo,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(req.identify(), ...values, photo, Date.now()).lastInsertRowid
    res.json({ id })
  })
  app.get('/api/photo/:id', (req, res) => {
    const item = db
      .prepare(
        "SELECT photo FROM items WHERE id=? AND returned IS NULL AND (moderation='Approved' OR owner=? OR ?=1)",
      )
      .get(req.params.id, req.user?.id || -1, req.user?.admin || 0)
    check(item?.photo, 'Photo unavailable.', 404)
    res.type('webp').send(Buffer.from(item.photo))
  })
  app.post('/api/save/:id', (req, res) => {
    const id = req.params.id
    check(
      db
        .prepare("SELECT 1 FROM items WHERE id=? AND moderation='Approved' AND returned IS NULL")
        .get(id),
      'Report missing.',
      404,
    )
    db.prepare(
      req.body.saved
        ? 'INSERT OR IGNORE INTO saved VALUES(?,?)'
        : 'DELETE FROM saved WHERE user=? AND item=?',
    ).run(req.identify(), id)
    res.json({})
  })
}

export function listings(db, user) {
  return db
    .prepare(
      `SELECT id,type,title,category,location,day,description,created,status,sample,returned,moderation,
 owner=? AS mine, CASE WHEN owner=? THEN feature END AS feature,
 photo IS NOT NULL AS photo, EXISTS(SELECT 1 FROM saved WHERE user=? AND item=id) AS saved
 FROM items WHERE (returned IS NULL AND moderation='Approved') OR owner=? ORDER BY created DESC,id DESC`,
    )
    .all(user, user, user, user)
}

export async function validateReport(data) {
  const type = field(data, 'type', 4, 5)
  check(['Found', 'Lost'].includes(type), 'Choose lost or found.')
  const category = field(data, 'category', 2, 30)
  check(categories.includes(category), 'Choose a category.')
  const day = field(data, 'day', 10, 10)
  const time = Date.parse(day)
  check(
    /^\d{4}-\d\d-\d\d$/.test(day) &&
      time <= Date.now() + 86400000 &&
      new Date(time).toISOString().startsWith(day),
    'Choose a valid date.',
  )
  const values = [
    type,
    field(data, 'title', 3, 70),
    category,
    field(data, 'location', 2, 80),
    day,
    field(data, 'description', 10, 600),
    field(data, 'feature', 4, 300),
    ...contactInfo(data),
  ]
  let photo = null
  if (data.photo) {
    try {
      const image = sharp(Buffer.from(data.photo, 'base64'), { limitInputPixels: 25000000 })
      check(['jpeg', 'png', 'webp'].includes((await image.metadata()).format))
      photo = await image
        .rotate()
        .resize(1100, 1100, { fit: 'inside', withoutEnlargement: true })
        .webp()
        .toBuffer()
    } catch {
      check(false, 'Choose a smaller, valid JPG, PNG or WebP image.')
    }
  }
  return { values, photo }
}
