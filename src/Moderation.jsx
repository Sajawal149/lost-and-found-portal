import { useState } from 'react'
import { Check, Eye, EyeOff, ShieldCheck, X } from 'lucide-react'

const tabs = ['Pending', 'Approved', 'Declined']

function Listing({ item, decide }) {
  const [visible, show] = useState(false)
  const [loaded, ready] = useState(false)
  const [busy, sending] = useState(false)
  const [error, setError] = useState('')
  const [confirm, ask] = useState(false)
  async function review(action) {
    sending(true)
    setError('')
    try {
      await decide(item, action)
    } catch (err) {
      setError(err.message)
    } finally {
      sending(false)
    }
  }
  return (
    <section className="box review-item">
      {item.photo ? (
        <div className="review-photo">
          {visible && (
            <img
              src={'/api/photo/' + item.id}
              alt={item.title}
              onLoad={() => ready(true)}
              onError={() => setError('Could not load this photo. Hide it and try again.')}
            />
          )}
          <button
            className="outline"
            onClick={() => {
              setError('')
              show(!visible)
            }}
          >
            {visible ? (
              <>
                <EyeOff size={16} />
                Hide photo
              </>
            ) : (
              <>
                <Eye size={16} />
                View photo
              </>
            )}
          </button>
        </div>
      ) : null}
      <div className="review-copy">
        <div className="line">
          <span className={'badge ' + item.type}>{item.type}</span>
          <small>
            #{item.id} · {item.category}
          </small>
        </div>
        <h2>{item.title}</h2>
        <p>
          {item.location} · {item.day}
        </p>
        <p className="review-description">{item.description}</p>
        {item.status === 'Reserved' && <p>Reserved for pickup</p>}
        {confirm ? (
          <div className="notice">
            <span>
              Remove this listing from public view? Any active claims and reservations will close.
            </span>
            <button disabled={busy} className="outline" onClick={() => review('decline')}>
              Confirm removal
            </button>
            <button disabled={busy} onClick={() => ask(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="row">
            {item.moderation !== 'Approved' && (
              <button
                className="primary"
                disabled={busy || (!!item.photo && !loaded)}
                onClick={() => review('approve')}
              >
                <Check size={17} />
                Approve
              </button>
            )}
            {item.moderation !== 'Declined' && (
              <button
                className="outline"
                disabled={busy}
                onClick={() => (item.moderation === 'Approved' ? ask(true) : review('decline'))}
              >
                <X size={17} />
                {item.moderation === 'Approved' ? 'Remove listing' : 'Decline'}
              </button>
            )}
          </div>
        )}
        {!!item.photo && !loaded && item.moderation !== 'Approved' && (
          <small>View the photo before approving.</small>
        )}
        {error && <div role="alert">{error}</div>}
      </div>
    </section>
  )
}

export default function Moderation({ queue, moderate }) {
  const [tab, select] = useState('Pending')
  const [message, announce] = useState('')
  const list = queue.filter((i) => i.moderation === tab)
  async function decide(item, action) {
    await moderate(item, action)
    announce('Listing #' + item.id + (action === 'approve' ? ' is now public.' : ' is hidden.'))
  }
  return (
    <>
      <h1>Review listings</h1>
      <p className="sub">
        Check the title, description and photo before publishing. Photos stay covered until you open
        them.
      </p>
      <div className="row tabs review-tabs">
        {tabs.map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              select(t)
              announce('')
            }}
          >
            {t} ({queue.filter((i) => i.moderation === t).length})
          </button>
        ))}
      </div>
      <div role="status">{message && <p className="notice">{message}</p>}</div>
      {list.length ? (
        list.map((i) => <Listing key={i.id} item={i} decide={decide} />)
      ) : (
        <div className="empty">
          <ShieldCheck size={32} />
          <h2>{tab === 'Pending' ? 'All caught up' : 'No ' + tab.toLowerCase() + ' listings'}</h2>
        </div>
      )}
    </>
  )
}
