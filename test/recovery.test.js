import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'

const preview = process.env.TEST_SUPABASE === '1'
const random = () => randomBytes(10).toString('hex')

function browser(api) {
  let cookie = ''
  return async (body, status = 200) => {
    const response = await fetch(api + (body ? 'auth' : 'portal'), {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', 'X-Portal': '1', cookie },
      body: JSON.stringify(body),
    })
    assert.equal(response.status, status, body?.action || 'portal')
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie
    return response.json()
  }
}

test('password recovery is one-time, bound to an account and revokes all its sessions', async (t) => {
  const child = spawn(process.execPath, [preview ? 'scripts/preview.js' : 'server/main.js'], {
    env: { ...process.env, DB_FILE: ':memory:', HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill())
  const [message] = await once(child.stdout, 'data')
  const api = 'http://127.0.0.1:' + message.toString().trim().split(' ').at(-1) + '/api/'
  const username = 'recovery ' + random()
  const password = random()
  const replacement = random()

  const a = browser(api), b = browser(api), signedOut = browser(api)
  const { recoveryCode: original } = await a({ action: 'register', username, password })
  assert.ok(/^[A-F0-9]{4}(-[A-F0-9]{4}){7}$/.test(original))
  const portal = await a()
  assert.equal(portal.hasRecovery, true)
  assert.ok(!JSON.stringify(portal).includes(original) && !('recovery_digest' in portal))
  const login = { action: 'login', username, password }
  await b(login)
  const rotate = { ...login, action: 'rotate' }
  await signedOut(rotate, 401)
  await a({ ...rotate, password: random() }, 401)
  const { recoveryCode: current } = await a(rotate)
  assert.ok(current && current !== original)
  const reset = { action: 'reset', username, code: original, password: replacement }
  const invalid = await signedOut(reset, 400)
  const unknown = await signedOut({ ...reset, username: random() }, 400)
  assert.equal(invalid.error, unknown.error)
  assert.equal((await b()).username, username)
  reset.code = current.toLowerCase().replaceAll('-', ' ')
  async function attempt() {
    const response = await fetch(api + 'auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Portal': '1' },
      body: JSON.stringify(reset),
    })
    return { status: response.status, data: await response.json() }
  }
  const results = await Promise.all([attempt(), attempt()])
  assert.deepEqual(results.map(r => r.status).sort(), [200, 400])
  const next = results.find(r => r.status === 200).data.recoveryCode
  assert.ok(next && next !== current)
  for (const session of [a, b, signedOut]) assert.ok(!(await session()).username)
  await signedOut(login, 401)
  await signedOut({ ...login, password: replacement })
  assert.equal((await signedOut()).username, username)
  await a({ ...reset, code: next, password: random() })
  assert.ok(!(await signedOut()).username)
})

// Start with the schema that existed before password recovery was added.
test('existing users can opt in without losing their moderator role', { skip: preview }, async t => {
  const { DatabaseSync } = await import('node:sqlite')
  const { scryptSync } = await import('node:crypto')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const dir = mkdtempSync(join(tmpdir(), 'campus-recovery-'))
  const path = join(dir, 'old.db')
  const username = 'legacy user'
  const password = random()
  const salt = random()
  const db = new DatabaseSync(path)
  db.exec('CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT UNIQUE, salt TEXT, hash BLOB)')
  db.prepare('INSERT INTO users(username,salt,hash) VALUES(?,?,?)')
    .run(username, salt, scryptSync(password, salt, 64))
  const child = spawn(process.execPath, ['server/main.js'], {
    env: { ...process.env, DB_FILE: path, HOST: '127.0.0.1', PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(async () => {
    db.close()
    if (child.exitCode === null) {
      const exit = once(child, 'exit')
      child.kill()
      await exit
    }
    rmSync(dir, { recursive: true, force: true })
  })
  const [message] = await once(child.stdout, 'data')
  const api = 'http://127.0.0.1:' + message.toString().trim().split(' ').at(-1) + '/api/'
  db.prepare('INSERT INTO moderators SELECT id FROM users WHERE username=?').run(username)
  const request = browser(api)
  await request({ action: 'login', username, password })
  assert.equal((await request()).hasRecovery, false)
  const { recoveryCode } = await request({ action: 'rotate', username, password })
  assert.equal((await request()).hasRecovery, true)
  const replacement = random()
  await request({ action: 'reset', username, password: replacement, code: recoveryCode })
  assert.equal((await request()).admin, false)
  await request({ action: 'login', username, password: replacement })
  assert.equal((await request()).admin, true)
})
