import Account from './Account'
import { parseUsername } from '../username.js'
import { useEffect, useRef, useState } from 'react'
import { X, LockKeyhole, MapPin, CalendarDays } from 'lucide-react'
import { categories } from '../categories'
import { Badge, Photo } from './Browse'

function Contact() {
  return (
    <>
      <div className="pair">
        <label>
          Your name
          <input required name="name" autoComplete="name" minLength="2" maxLength="60" />
        </label>
        <label>
          Contact email
          <input required name="email" type="email" autoComplete="email" maxLength="150" />
        </label>
      </div>
      <small>Email addresses are shared only after approval. Check My activity for updates.</small>
    </>
  )
}

function Report() {
  const [type, setType] = useState('Lost')
  const [today] = useState(() =>
    new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10),
  )
  return (
    <>
      <h2 id="heading">Report an item</h2>
      <p>
        Only you and the admin can see your report until it’s approved. Check My activity for
        updates.
      </p>
      <div className="row choices">
        {['Lost', 'Found'].map((t) => (
          <button
            className="outline"
            type="button"
            key={t}
            aria-pressed={type === t}
            onClick={() => setType(t)}
          >
            I {t.toLowerCase()} something
          </button>
        ))}
      </div>
      <input type="hidden" name="type" value={type} />
      <div className="pair">
        <label>
          Item name
          <input
            required
            name="title"
            minLength="3"
            maxLength="70"
            placeholder="e.g. Blue pencil case"
          />
        </label>
        <label>
          Category
          <select name="category" required defaultValue="">
            <option disabled value="">
              Choose category
            </option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Campus location
          <input
            required
            name="location"
            minLength="2"
            maxLength="80"
            placeholder="e.g. Central Library"
          />
        </label>
        <label>
          Date {type.toLowerCase()}
          <input required name="day" type="date" defaultValue={today} max={today} />
        </label>
      </div>
      <label>
        Public description
        <textarea
          required
          name="description"
          minLength="10"
          maxLength="600"
          placeholder="Color, size, and where you last saw it…"
        />
      </label>
      <label>
        Public photo (optional)
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
      </label>
      <small>
        Keep personal details, ID numbers and identifying marks out of public fields and photos.
      </small>
      <label>
        <span>
          <LockKeyhole size={15} /> Private identifying feature
        </span>
        <input
          name="feature"
          required
          minLength="4"
          maxLength="300"
          placeholder="e.g. Initials sewn inside the pocket"
        />
      </label>
      <small>Only you can see this clue. Compare it with responses before approving a match.</small>
      <Contact />
    </>
  )
}

async function photoData(file) {
  if (!file?.size) return null
  if (file.size > 12000000) throw Error('Use a photo under 12 MB.')
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height))
  canvas.width = bitmap.width * scale
  canvas.height = bitmap.height * scale
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.82).split(',')[1]
}

export default function Dialogs({ modal, setModal, data, submit }) {
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [usernameError, setUsernameError] = useState('')
  function clearError() {
    setUsernameError('')
    setError('')
  }
  const [mode, setMode] = useState(data.username ? 'logout' : modal.register ? 'register' : 'login')
  const [code, setCode] = useState('')
  function change(next) {
    clearError()
    setCode('')
    setMode(next)
  }
  const { kind, id, action } = modal
  const item = data.items.find((i) => i.id === id)
  const claim = data.claims.find((c) => c.id === id)
  const close = () => setModal(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  let content, button, path
  if (kind === 'auth') {
    content = <Account key={mode} {...{ data, mode, change, busy, code, close, usernameError, clearError }} />
    if (!code) {
      button = {
        logout: 'Sign out', login: 'Sign in', register: 'Create account', reset: 'Reset password',
        rotate: data.hasRecovery ? 'Replace code' : 'Generate code',
      }[mode]
      path = 'auth'
    }
  } else if (kind === 'report') {
    content = <Report />
    button = 'Submit for review'
    path = 'items'
  } else if (kind === 'detail' && item) {
    const sent = data.claims.find(
      (c) => c.item === id && !c.incoming && ['Pending', 'Approved'].includes(c.state),
    )
    const found = item.type === 'Found'
    content = (
      <>
        <h2 id="heading">{item.title}</h2>
        {!!item.photo && (
          <div className="photo">
            <Photo item={item} />
            <Badge item={item} />
          </div>
        )}
        <div className="row details">
          {item.type} · {item.category}
          <span>
            <MapPin size={16} />
            {item.location}
          </span>
          <span>
            <CalendarDays size={16} />
            {item.day}
          </span>
        </div>
        <p>{item.description}</p>
        {!!item.sample && (
          <small>
            Sample listing for practice. Requests here won’t receive a reply. Use a new report to
            test pickup.
          </small>
        )}
        {item.mine || sent ? (
          <a className="outline" href="#activity" onClick={close}>
            {sent ? sent.state + ' · ' : ''}View in My activity
          </a>
        ) : item.status === 'Reserved' ? (
          <p>Reserved for pickup</p>
        ) : (
          <>
            <h3>{found ? 'Is this yours?' : 'Did you find this?'}</h3>
            <label>
              Private identifying detail
              <textarea
                name="proof"
                required
                minLength="8"
                maxLength="400"
                placeholder="Describe something only the owner or finder would know…"
              />
            </label>
            <small>
              The reporter will see your name and answer. Never send passwords or ID numbers.
            </small>
            <Contact />
          </>
        )}
      </>
    )
    if (!item.mine && !sent && item.status === 'Open') {
      button = found ? 'Submit claim' : 'I found this item'
      path = 'claims/' + id
    }
  } else if (kind === 'withdraw' && item) {
    button = 'Withdraw report'
    path = 'withdraw/' + id
    content = (
      <>
        <h2 id="heading">Withdraw {item.title}?</h2>
        <p>
          This closes all pending requests and removes the listing. It will not count as a return.
        </p>
      </>
    )
  } else if (kind === 'review' && claim) {
    button = {
      approve: 'Approve & reserve',
      decline: 'Decline request',
      cancel: 'Cancel request',
      return: 'Confirm return',
    }[action]
    path = 'review/' + id
    content = (
      <>
        <h2 id="heading">{button}</h2>
        <h3>{claim.title}</h3>
        <input type="hidden" name="action" value={action} />
        {action === 'approve' ? (
          <>
            <p>
              Approve only if the identifying detail matches. Both students will see each other’s
              contact email.
            </p>
            <label>
              Pickup location and time
              <textarea
                name="pickup"
                required
                minLength="5"
                maxLength="240"
                placeholder="e.g. Library front desk, Monday at 2 pm"
              />
            </label>
            <small>Choose a staffed, public campus location.</small>
          </>
        ) : (
          <p>
            {action === 'return'
              ? 'Confirm only after the owner has collected the item. This closes the report and all other requests.'
              : claim.state === 'Approved'
                ? 'This will release the reservation and reopen the listing.'
                : 'This will close the request.'}
          </p>
        )}
      </>
    )
  } else content = <h2 id="heading">This listing is no longer available.</h2>

  return (
    <dialog
      ref={ref}
      aria-labelledby="heading"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <button className="close" aria-label="Close" disabled={busy} onClick={close}>
        <X size={20} />
      </button>
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault()
          if (!path || busy) return
          const form = e.currentTarget
          const values = Object.fromEntries(new FormData(form))
          clearError()
          if (kind === 'auth' && values.action !== 'logout') {
            const { error } = parseUsername(values.username)
            if (error) {
              setUsernameError(error)
              form.elements.username.focus()
              return
            }
          }
          if (kind === 'auth' && mode === 'reset') {
            if (values.password !== values.confirm) {
              setError('The new passwords don’t match.')
              form.elements.confirm.focus()
              return
            }
            delete values.confirm
          }
          setBusy(true)
          try {
            if (kind === 'report') values.photo = await photoData(values.photo)
            const result = await submit(path, values)
            if (result?.recoveryCode) setCode(result.recoveryCode)
            if (result?.setup) change('logout')
            setBusy(false)
          } catch (err) {
            if (kind === 'auth' && mode === 'register' && err.status === 409) {
              setUsernameError('This username is taken. Try another one or sign in.')
              form.elements.username.focus()
            } else {
              setError(err.message)
            }
            setBusy(false)
          }
        }}
      >
        {content}
        {error && <div role="alert">{error}</div>}
        {button && (
          <button className="primary" disabled={busy}>
            {busy ? 'Saving…' : button}
          </button>
        )}
      </form>
    </dialog>
  )
}
