import { readFileSync } from 'node:fs'
import { categories } from '../categories.js'

// Development fixtures live in their own database, never the production default.
export function seed(db) {
  if (db.prepare('SELECT 1 FROM items LIMIT 1').get()) return
  const owner = db.prepare('INSERT INTO users DEFAULT VALUES').run().lastInsertRowid
  const examples = [
    [
      'Apple AirPods Pro',
      'Central Library',
      0,
      'White earbuds with their charging case near the reading desks.',
      0.3,
    ],
    [
      'Black Backpack',
      'Engineering Block',
      1,
      'Black zip-up backpack with a small tan patch, last seen on a bench.',
      1,
    ],
    [
      'Lavender Water Bottle',
      'Student Center',
      2,
      'Insulated bottle with a black lid on the outside tables.',
      2,
    ],
    [
      'Keys with Blue Strap',
      'Main Cafeteria',
      3,
      'Several silver keys attached to a navy fabric loop.',
      3,
    ],
    ['Silver Headphones', 'Computer Lab', 0, 'Silver wireless headphones with padded ear cups.', 5],
    [
      'Brown Leather Wallet',
      'Sports Complex',
      4,
      'A worn leather wallet near the entrance steps.',
      6,
    ],
    [
      'Black Reading Glasses',
      'Central Library',
      8,
      'A pair of rectangular black glasses left near the bookshelves.',
      10,
    ],
    ['Green Notebook', 'Science Block', 7, 'Dark green notebook with an elastic closure.', 26],
    ['Navy Baseball Cap', 'Football Ground', 6, 'Plain navy cap near the edge of the field.', 48],
  ]
  examples.forEach(([title, location, index, description, hours], i) => {
    const created = Date.now() - hours * 3600000
    db.prepare(
      `INSERT INTO items(owner,type,title,location,category,description,created,day,photo,sample,moderation,name,email) VALUES(?,?,?,?,?,?,?,?,?,1,'Approved','Demo student','demo@example.org')`,
    ).run(
      owner,
      i % 2 ? 'Lost' : 'Found',
      title,
      location,
      categories[index],
      description,
      created,
      new Date(created).toISOString().slice(0, 10),
      readFileSync('server/sample/' + i + '.webp'),
    )
  })
  const now = new Date()
  ;[6, 9, 7, 13, 11, 8].forEach((count, i) => {
    const month = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5 + i, 1)
    for (let j = 0; j < count; j++)
      db.prepare(
        "INSERT INTO items(owner,type,created,returned,status,sample,moderation) VALUES(?,?,?,?,'Returned',1,'Approved')",
      ).run(owner, j % 2 ? 'Lost' : 'Found', month, month)
  })
}
