import { check } from './accounts.js'

export function decision(body) {
  const { action, expected } = body || {}
  check(
    ['approve', 'decline'].includes(action) &&
      ['Pending', 'Approved', 'Declined'].includes(expected),
    'Invalid decision.',
  )
  return { action, expected }
}

export function reviewQueue(db, admin) {
  if (!admin) return []
  return db
    .prepare(
      `SELECT id,type,title,category,location,day,description,created,status,moderation,
 photo IS NOT NULL AS photo FROM items WHERE returned IS NULL ORDER BY created DESC,id DESC`,
    )
    .all()
}

export function moderation(app, db) {
  db.exec('CREATE TABLE IF NOT EXISTS moderators(user_id INTEGER PRIMARY KEY REFERENCES users)')
  if (
    !db
      .prepare('PRAGMA table_info(items)')
      .all()
      .some((c) => c.name === 'moderation')
  ) {
    db.exec(`BEGIN IMMEDIATE;
 ALTER TABLE items ADD COLUMN moderation TEXT NOT NULL DEFAULT 'Pending'
 CHECK(moderation IN ('Pending','Approved','Declined'));
 ALTER TABLE items ADD COLUMN reviewed_by INTEGER REFERENCES users;
 ALTER TABLE items ADD COLUMN reviewed_at INTEGER;
 UPDATE items SET moderation='Approved' WHERE sample=1 OR status!='Open';
 COMMIT;`)
  }
  app.post('/api/moderate/:id', (req, res) => {
    check(req.user?.admin, 'Admin access required.', 403)
    const { action, expected } = decision(req.body)
    const id = req.params.id
    const state = action === 'approve' ? 'Approved' : 'Declined'
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = db
        .prepare(
          `UPDATE items SET moderation=?, reviewed_by=?, reviewed_at=?,
 status=CASE WHEN ?='Declined' THEN 'Open' ELSE status END
 WHERE id=? AND moderation=? AND returned IS NULL`,
        )
        .run(state, req.user.id, Date.now(), state, id, expected)
      check(result.changes, 'Listing changed. Refresh and try again.', 409)
      if (state === 'Declined')
        db.prepare(
          "UPDATE claims SET state='Closed',pickup=NULL WHERE item=? AND state IN ('Approved','Pending')",
        ).run(id)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    res.json({})
  })
}
