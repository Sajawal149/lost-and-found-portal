import { check, field } from './accounts.js'
import { contactInfo } from './items.js'

export function claims(app, db) {
  db.exec(`CREATE TABLE IF NOT EXISTS claims(
 id INTEGER PRIMARY KEY,item INTEGER REFERENCES items,user INTEGER REFERENCES users,
 name TEXT,email TEXT,proof TEXT, state TEXT DEFAULT 'Pending', pickup TEXT);
 CREATE UNIQUE INDEX IF NOT EXISTS active ON claims(item,user) WHERE state IN ('Pending','Approved');`)
  app.post('/api/withdraw/:id', (req, res) => {
    const id = req.params.id
    check(
      db
        .prepare(
          "UPDATE items SET status='Withdrawn',photo=NULL,returned=? WHERE id=? AND owner=? AND status='Open'",
        )
        .run(Date.now(), id, req.user?.id || -1).changes,
      'Only the reporter can withdraw an open listing.',
      403,
    )
    db.prepare("UPDATE claims SET state='Closed' WHERE item=? AND state='Pending'").run(id)
    res.json({})
  })
  app.post('/api/claims/:item', (req, res) => {
    const item = db
      .prepare('SELECT * FROM items WHERE id=? AND moderation=?')
      .get(req.params.item, 'Approved')
    check(item?.status === 'Open', 'This item is no longer available.', 409)
    check(item.owner !== req.user?.id, 'You posted this item.')
    const details = [...contactInfo(req.body), field(req.body, 'proof', 8, 400)]
    const user = req.identify()
    check(
      db
        .prepare('INSERT OR IGNORE INTO claims(item,user,name,email,proof) VALUES(?,?,?,?,?)')
        .run(item.id, user, ...details).changes,
      'Your request is already active.',
      409,
    )
    res.json({})
  })
  app.post('/api/review/:id', (req, res) => {
    const user = req.user?.id
    const row = db
      .prepare(
        'SELECT c.*,i.owner,i.status FROM claims c JOIN items i ON i.id=c.item WHERE c.id=? AND i.moderation=?',
      )
      .get(req.params.id, 'Approved')
    check(user && row && (row.owner === user || row.user === user), 'Request unavailable.', 403)
    const { action } = req.body
    const owner = row.owner === user
    const pending = row.state === 'Pending'
    check(pending || row.state === 'Approved', 'This request is closed.', 409)
    const update = (state, pickup = null) =>
      db.prepare('UPDATE claims SET state=?,pickup=? WHERE id=?').run(state, pickup, row.id)
    const status = (value, time = null) =>
      db.prepare('UPDATE items SET status=?,returned=? WHERE id=?').run(value, time, row.item)
    // No await between validation and commit. All transitions run on the same SQLite connection.
    db.exec('BEGIN IMMEDIATE')
    try {
      if (action === 'cancel') {
        update('Cancelled')
        if (!pending) status('Open')
      } else {
        check(owner, 'Only the reporter can review requests.', 403)
        if (action === 'approve' && pending && row.status === 'Open') {
          update('Approved', field(req.body, 'pickup', 5, 240))
          status('Reserved')
        } else if (action === 'decline' && pending) update('Declined')
        else if (action === 'return' && !pending) {
          status('Returned', Date.now())
          update('Returned')
          db.prepare("UPDATE claims SET state='Closed' WHERE item=? AND state='Pending'").run(
            row.item,
          )
        } else check(false, 'This action is no longer available.', 409)
      }
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
    res.json({})
  })
}

export function requests(db, user) {
  return db
    .prepare(
      `SELECT c.id,item,proof,state,pickup,CASE WHEN i.moderation='Approved' OR i.owner=? THEN i.title ELSE 'Removed listing' END AS title,i.type,i.owner=? AS incoming,
 CASE WHEN i.owner=? THEN c.name ELSE i.name END AS name,
 CASE WHEN state='Approved' THEN CASE WHEN i.owner=? THEN c.email ELSE i.email END END AS email
 FROM claims c JOIN items i ON c.item=i.id WHERE i.owner=? OR c.user=? ORDER BY c.id DESC`,
    )
    .all(user, user, user, user, user, user)
}
