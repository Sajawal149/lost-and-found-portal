import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseUsername } from '../username.js'
import { matches } from '../src/matches.js'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'

let child, base
const folder = mkdtempSync(join(tmpdir(), 'campus-test-'))
const dbFile = join(folder, 'test.db')
const admin = student()
async function publish(id) {
  return admin('moderate/' + id, { action: 'approve', expected: 'Pending' })
}
before(async () => {
  child = spawn(
    process.execPath,
    [process.env.TEST_SUPABASE === '1' ? 'scripts/preview.js' : 'server/main.js'],
    {
      env: { ...process.env, PORT: '0', HOST: '127.0.0.1', DB_FILE: dbFile },
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  )
  const [message] = await once(child.stdout, 'data')
  base = 'http://127.0.0.1:' + message.toString().trim().split(' ').at(-1) + '/api/'
  if (process.env.TEST_SUPABASE === '1') {
    await admin('auth', {
      action: 'login',
      username: process.env.TEST_ADMIN,
      password: process.env.TEST_PASSWORD,
    })
  } else {
    await admin('auth', {
      action: 'register',
      username: 'Test Reviewer',
      password: 'test-only-password',
    })
    const db = new DatabaseSync(dbFile)
    db.exec("INSERT INTO moderators SELECT id FROM users WHERE username='test reviewer'")
    db.close()
  }
  assert.equal((await admin()).admin, true)
})
after(async () => {
  if (child?.exitCode === null) {
    const exit = once(child, 'exit')
    child.kill()
    await exit
  }
  rmSync(folder, { recursive: true, force: true })
})

function student() {
  let cookie = ''
  const request = async (path = 'portal', body, status = 200) => {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'X-Portal': '1', 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(body),
    })
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
    const result = await response.json()
    assert.equal(response.status, status, path + ' ' + JSON.stringify(result))
    return result
  }
  request.photo = async (id) => (await fetch(base + 'photo/' + id, { headers: { cookie } })).status
  return request
}
const report = {
  type: 'Found',
  title: 'Laptop',
  category: 'Electronics',
  location: 'Lab',
  description: 'Blue laptop on front desk',
  day: '2025-10-10',
  name: 'Finder',
  email: 'finder@example.org',
  feature: 'Private engraving',
}
const proof = { name: 'Owner', email: 'owner@example.org', proof: 'The initials on the back' }
const approve = { action: 'approve', pickup: 'North desk at 2 pm' }

test('Private clues, competing claims, reservation and one counted handoff', async () => {
  const a = student(),
    b = student(),
    c = student()
  const { id } = await a('items', report)
  await publish(id)
  const path = 'claims/' + id
  await a(path, proof, 400)
  await b(path, proof)
  await b(path, proof, 409)
  await c(path, proof)
  const owner = await a()
  assert.equal(owner.items[0].feature, report.feature)
  assert.equal(owner.claims[0].email, null)
  assert.equal((await b()).items[0].feature, null)
  assert.equal((await b()).claims[0].email, null)
  const first = 'review/' + owner.claims[1].id,
    second = 'review/' + owner.claims[0].id
  await b(first, approve, 403)
  await c(first, approve, 403)
  await a(first, approve)
  await a(second, approve, 409)
  await a('withdraw/' + id, {}, 403)
  assert.equal((await b()).claims[0].email, report.email)
  assert.equal((await c()).claims[0].pickup, null)
  assert.equal((await a()).claims[1].email, proof.email)
  const stranger = await student()()
  assert.equal(stranger.claims.length, 0)
  assert.doesNotMatch(JSON.stringify(stranger), /example.org|engraving|initials|North desk/)
  assert.equal(stranger.stats[0].returned, 0)
  await b(first, { action: 'return' }, 403)
  await a(first, { action: 'return' })
  await a(first, { action: 'return' }, 409)
  assert.equal((await c()).claims[0].state, 'Closed')
  assert.equal((await b()).items.length, 0)
  assert.equal((await b()).stats[0].returned, 1)
})

test('Lost item, photo, cancellation, withdrawal and validation', async () => {
  const a = student(),
    b = student()
  await a('items', { ...report, email: '' }, 400)
  await a('items', { ...report, feature: '' }, 400)
  await a('items', { ...report, photo: 'bad image' }, 400)
  const { id } = await a('items', {
    ...report,
    type: 'Lost',
    photo: readFileSync('server/sample/2.webp').toString('base64'),
  })
  await publish(id)
  assert.equal((await fetch(base + 'photo/' + id)).headers.get('content-type'), 'image/webp')
  await b('claims/' + id, proof)
  const path = 'review/' + (await b()).claims[0].id
  await a(path, approve)
  await b(path, { action: 'cancel' })
  assert.equal((await b()).items[0].status, 'Open')
  await b('withdraw/' + id, {}, 403)
  await a('withdraw/' + id, {})
  assert.equal((await fetch(base + 'photo/' + id)).status, 404)
  assert.equal((await b()).items.length, 0)
})

test('Saved reports and guest history persist through registration', async () => {
  const a = student(),
    b = student()
  const { id } = await a('items', report)
  await publish(id)
  await a('save/' + id, { saved: true })
  const creds = { username: 'student1', password: 'test-password' }
  await a('auth', { ...creds, action: 'register' })
  await a('auth', { action: 'logout' })
  assert.equal((await a()).items[0].mine, 0)
  await b('auth', { ...creds, action: 'register' }, 409)
  await b('auth', { ...creds, action: 'login', password: 'not-my-password' }, 401)
  await b('auth', { ...creds, action: 'login' })
  const item = (await b()).items[0]
  assert.equal(item.mine, 1)
  assert.equal(item.saved, 1)
})

test('Suggestions require an opposite, available report with public details in common', () => {
  const match = {
    moderation: 'Approved',
    ...report,
    type: 'Lost',
    title: 'Blue laptop',
    location: 'Other',
    status: 'Open',
  }
  const unrelated = { ...match, title: 'Earphones' }
  assert.deepEqual(
    matches(report, [
      match,
      unrelated,
      { ...match, mine: true },
      { ...match, moderation: 'Pending' },
      { ...match, status: 'Reserved' },
      { ...match, type: 'Found' },
    ]),
    [match],
  )
})

test('full names register and sign in across case and spacing changes', async () => {
  const a = student()
  const b = student()
  const password = 'test-only-password'
  const username = 'Sample Student'
  await a('auth', { action: 'register', username, password })
  assert.equal((await a()).username, 'sample student')
  await a('auth', { action: 'logout' })
  const spaced = { username: '  SAMPLE   Student  ', password }
  await b('auth', { action: 'register', ...spaced }, 409)
  await b('auth', { action: 'login', ...spaced })
  assert.equal((await b()).username, 'sample student')
})

test('invalid usernames are identified and password requirements still apply', async () => {
  const a = student()
  const input = { action: 'register', username: 'Student Name', password: 'test-only-password' }
  for (const username of ['   ', 'Alex@Example', 'Alex\nKhan']) {
    assert.match(parseUsername(username).error, /username/i)
  }
  const result = await a('auth', { ...input, password: 'short' }, 400)
  assert.match(result.error, /password/i)
})

test('unreviewed photos and reports stay private across direct endpoints and decisions', async () => {
  const owner = student(),
    stranger = student()
  const title = 'Hidden test item'
  const before = await stranger()
  const { id } = await owner('items', {
    ...report,
    title,
    photo: readFileSync('server/sample/1.webp').toString('base64'),
    moderation: 'Approved',
    admin: true,
  })
  const path = 'moderate/' + id
  const approval = { action: 'approve', expected: 'Pending' }
  const publicView = await stranger()
  assert.deepEqual(publicView.stats, before.stats)
  assert.deepEqual(publicView.queue, [])
  assert.equal(publicView.admin, false)
  assert.ok(!JSON.stringify(publicView).includes(title))
  assert.equal((await owner()).items.find((i) => i.id === id).moderation, 'Pending')
  assert.equal(await stranger.photo(id), 404)
  assert.equal(await owner.photo(id), 200)
  assert.equal(await admin.photo(id), 200)
  const queued = (await admin()).queue.find((i) => i.id === id)
  assert.equal(queued.title, title)
  assert.equal(queued.feature, undefined)
  assert.equal(queued.email, undefined)
  await stranger(path, approval, 403)
  await owner(path, { ...approval, admin: true }, 403)
  await stranger('save/' + id, { saved: true }, 404)
  await stranger('claims/' + id, proof, 409)
  await admin(path, { action: 'decline', expected: 'Pending' })
  await admin(path, approval, 409)
  assert.equal((await owner()).items.find((i) => i.id === id).moderation, 'Declined')
  assert.equal(await stranger.photo(id), 404)
  await admin(path, { action: 'approve', expected: 'Declined' })
  assert.equal(await stranger.photo(id), 200)
  await stranger('claims/' + id, proof)
  const cid = (await owner()).claims[0].id
  await owner('review/' + cid, approve)
  await admin(path, { action: 'decline', expected: 'Approved' })
  assert.equal(await stranger.photo(id), 404)
  const after = await stranger()
  assert.equal(after.claims[0].state, 'Closed')
  assert.equal(after.claims[0].email, null)
  assert.ok(!JSON.stringify(after).includes(title))
  await owner('withdraw/' + id, {})
  await admin(path, { action: 'approve', expected: 'Declined' }, 409)
})
