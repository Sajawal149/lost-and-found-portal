import { useState } from 'react'
import { Copy, Check, KeyRound } from 'lucide-react'

function SavedCode({ code, reset, done }) {
  const [copyState, setCopyState] = useState('Copy code')
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setCopyState('Copied')
    } catch {
      setCopyState('Select the code above to copy it manually')
    }
  }
  return (
    <>
      <h2 id="heading">{reset ? 'Password reset' : 'Save your recovery code'}</h2>
      {reset && <p>You’re signed out on all devices. Save your new code before signing in.</p>}
      <p>
        Use this code once if you forget your password. It’s only shown here.
        Keep it in a password manager and never share it.
      </p>
      <div className="recovery-card">
        <code>{code}</code>
        <button type="button" className="link" onClick={copy} aria-live="polite">
          {copyState === 'Copied' ? <Check size={16} /> : <Copy size={16} />}
          {copyState}
        </button>
      </div>
      <button className="primary" type="button" onClick={done}>
        {reset ? 'I’ve saved it · Sign in' : 'I’ve saved my code'}
      </button>
    </>
  )
}

export default function Account({ data, mode, change, busy, code, close, usernameError, clearError }) {
  const reset = mode === 'reset'
  const register = mode === 'register'
  const rotate = mode === 'rotate'
  const generate = data.hasRecovery ? 'Replace recovery code' : 'Generate recovery code'
  const guest = data.claims.length || data.items.some((i) => i.mine || i.saved)

  function link(label, target) {
    return (
      <button type="button" className="link" disabled={busy} onClick={() => change(target)}>
        {label}
      </button>
    )
  }
  if (code) {
    return <SavedCode code={code} reset={reset} done={reset ? () => change('login') : close} />
  }
  if (mode === 'logout') {
    return (
      <>
        <h2 id="heading">Your account</h2>
        <p>Signed in as <strong>{data.username}</strong></p>
        <div className="recovery-card">
          <strong><KeyRound size={17} /> Password recovery</strong>
          <p>{data.hasRecovery
            ? 'Your recovery code is active. Replace it if you’ve lost it or shared it.'
            : 'Save a one-time code now so you can reset your password later.'}</p>
          {link(generate, 'rotate')}
        </div>
        <input type="hidden" name="action" value="logout" />
      </>
    )
  }
  const title = reset ? 'Reset password' : rotate ? generate : register ? 'Create account' : 'Sign in'
  let hint = guest
    ? 'Signing in replaces your guest session. Create an account to keep your guest activity.'
    : 'Access your reports, saved items and claims across devices.'
  if (register) hint = 'Keep your guest activity and access it on other devices.'
  if (rotate) hint = data.hasRecovery
    ? 'Confirm your password to replace your code. Your old code will stop working immediately.'
    : 'Confirm your password to get a one-time code for account recovery.'
  if (reset) hint = 'Enter your saved recovery code and a new password. This signs you out on all devices.'
  return (
    <>
      <h2 id="heading">{title}</h2>
      <p>{hint}</p>
      <input type="hidden" name="action" value={mode} />
      {rotate ? (
        <input type="hidden" name="username" value={data.username} />
      ) : (
        <>
          <label>
            Username
            <input name="username" required autoComplete="username" autoCapitalize="none"
              spellCheck={false} aria-invalid={!!usernameError} onChange={clearError}
              aria-describedby={register || usernameError ? 'username-help' : undefined} />
          </label>
          {usernameError ? (
            <div id="username-help" role="alert">{usernameError}</div>
          ) : register && (
            <small id="username-help">Use 3–30 characters. Spaces are allowed, for example Alex Khan.</small>
          )}
        </>
      )}
      {reset && (
        <label>
          Recovery code
          <input name="code" type="password" autoComplete="off" required maxLength="80"
            placeholder="Paste your one-time code" />
        </label>
      )}
      <label>
        {reset ? 'New password' : rotate ? 'Current password' : 'Password'}
        <input name="password" required type="password" minLength="8" maxLength="128"
          placeholder="At least 8 characters"
          autoComplete={register || reset ? 'new-password' : 'current-password'} />
      </label>
      {reset && (
        <>
          <label>
            Confirm new password
            <input name="confirm" type="password" required autoComplete="new-password" />
          </label>
          <small>No code? You’ll need your current password to generate one from your account.
            Without either, you can’t reset your password.</small>
        </>
      )}
      {mode === 'login' && link('Forgot password?', 'reset')}
      {rotate ? link('Back to account', 'logout') : reset ? link('Back to sign in', 'login')
        : register ? link('Already registered? Sign in', 'login') : link('New here? Create account', 'register')}
    </>
  )
}
