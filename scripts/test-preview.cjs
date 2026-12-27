const { spawn } = require('node:child_process')
const { once } = require('node:events')
const { randomBytes } = require('node:crypto')
// Use the Amazon Linux shared libraries bundled with the Chromium package.
process.env.AWS_EXECUTION_ENV = 'AWS_Lambda_nodejs20.x'
const chromium = require('@sparticuz/chromium')
const playwright = require('playwright-core')
const assert = require('node:assert/strict')

let step = 'starting Chromium'
async function test() {
  if (process.env.VERCEL_ENV !== 'preview') throw Error('Preview only')
  const browser = await playwright.chromium.launch({
    args: chromium.args, executablePath: await chromium.executablePath(), headless: true,
  })
  const child = spawn(process.execPath, ['scripts/preview.js'], {
    env: { ...process.env, PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  try {
    const [message] = await once(child.stdout, 'data')
    const url = 'http://127.0.0.1:' + message.toString().trim().split(' ').at(-1)
    const page = await browser.newPage({viewport:{width:390,height:844}})
    page.setDefaultTimeout(8000)
    const btn = name => page.getByRole('button',{name,exact:true}).click()
    const fill = (name,value) => page.locator('dialog [name="'+name+'"]').fill(value)
    const submit = () => page.locator('dialog button.primary').click()
    const random = () => randomBytes(10).toString('hex')
    const username = 'ui ' + random()
    const password = random(), next = random()
    const code = () => page.locator('dialog code').innerText()
    const fits = async () => assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    step = 'start signup'
    await page.goto(url)
    await btn('Sign in')
    await btn('New here? Create account')
    await fill('username', username)
    await fill('password',password)
    step = 'register'
    await submit()
    const first = await code()
    assert.ok(first.length===39)
    await fits()
    await submit()
    step = 'replace code'
    await btn(username)
    await btn('Replace recovery code')
    await fill('password',password)
    await submit()
    const active = await code()
    assert.ok(first!==active)
    await submit()
    step = 'sign out'
    await btn(username)
    await btn('Sign out')
    await btn('Sign in')
    await btn('Forgot password?')
    step = 'validate confirmation'
    await fits()
    await fill('username',username)
    await fill('code',first)
    await fill('password',next)
    await fill('confirm',random())
    await submit()
    await page.getByText('The new passwords don’t match.').waitFor()
    step = 'reject replaced code'
    await fill('confirm',next)
    await submit()
    await page.getByText('Invalid username or recovery code.').waitFor()
    step = 'reset'
    await fill('code',active)
    await submit()
    const fresh = await code()
    assert.ok(fresh!==active)
    await submit()
    step = 'sign back in'
    await page.setViewportSize({width:1280,height:840})
    await fill('username',username)
    await fill('password',next)
    await submit()
    await btn(username)
    await btn('Sign out')
    await page.getByRole('button',{name:'Sign in',exact:true}).waitFor()
    console.log('Browser recovery passed on mobile and desktop')
  } finally {
    child.kill()
    await browser.close()
  }
}
test().catch(err=>{console.error('Browser check failed at',step,err.name,step==='starting Chromium'?err.message.split('\n').filter(s=>s.includes('err]') || s.includes('error while loading')).join(' ').slice(-450):'');process.exit(1)})
