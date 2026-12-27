import { matches } from './matches'
import { CheckCircle, Inbox, ClipboardList, Mail, MapPin } from 'lucide-react'
import { Badge, Photo } from './Browse'

function Request({ claim, setModal }) {
  const { id, state, name, email, proof, pickup, incoming } = claim
  const review = (action) => () => setModal({ kind: 'review', id, action })
  return (
    <div className="request">
      <div className="line">
        <strong>{incoming ? 'Request from ' + name : claim.title}</strong>
        <Badge item={{ status: state }} />
      </div>
      <p>
        {incoming ? 'Identifying detail' : 'Your answer'} · {proof}
      </p>
      {state === 'Approved' && (
        <>
          <div className="pickup">
            <strong>
              <MapPin size={16} /> Pickup
            </strong>{' '}
            {pickup}
            <a href={'mailto:' + email}>
              <Mail size={16} />
              {name} · {email}
            </a>
            <small>
              Meet in public.{' '}
              {incoming ? 'Confirm below after the handoff.' : 'The reporter confirms the handoff.'}
            </small>
          </div>
          <div className="row">
            {!!incoming && (
              <button className="primary" onClick={review('return')}>
                <CheckCircle size={17} />
                Mark returned
              </button>
            )}
            <button className="link" onClick={review('cancel')}>
              Cancel reservation
            </button>
          </div>
        </>
      )}
      {state === 'Pending' &&
        (incoming ? (
          <div className="row">
            <button className="primary" onClick={review('approve')}>
              Approve
            </button>
            <button className="outline" onClick={review('decline')}>
              Decline
            </button>
          </div>
        ) : (
          <button className="link" onClick={review('cancel')}>
            Cancel request
          </button>
        ))}
    </div>
  )
}

export default function Activity({ data, setModal }) {
  const mine = data.items.filter((i) => i.mine)
  const outgoing = data.claims.filter((c) => !c.incoming)
  return (
    <>
      <h1>My activity</h1>
      {!data.username && (
        <div className="notice">
          Guest activity stays in this browser for up to 90 days. Clearing cookies removes your
          access.{' '}
          <button className="link" onClick={() => setModal({ kind: 'auth', register: true })}>
            Create an account to keep it
          </button>
        </div>
      )}
      <div className="columns">
        <section>
          <h2>
            <ClipboardList />
            My reports
          </h2>
          {!mine.length && (
            <p className="sub">Your reports and incoming requests will appear here.</p>
          )}
          {mine.map((i) => {
            const incoming = data.claims.filter((c) => c.item === i.id && c.incoming)
            const hidden = !i.returned && i.moderation !== 'Approved'
            const suggestions = !hidden && i.status === 'Open' ? matches(i, data.items) : []
            return (
              <div key={i.id} className="box">
                <div className="summary">
                  {!i.returned && (
                    <div className="photo">
                      <Photo item={i} />
                    </div>
                  )}
                  <div>
                    <h3>{i.title}</h3>
                    <p>
                      {i.type} · {i.location} · {i.day}
                    </p>
                  </div>
                  <Badge item={hidden ? { status: i.moderation } : i} />
                </div>
                {!i.returned && (
                  <>
                    <div className="clue">Private clue · {i.feature}</div>
                    {suggestions.length > 0 && (
                      <div className="suggestions">
                        <strong>Possible matches</strong>
                        {suggestions.map((m) => (
                          <button
                            key={m.id}
                            className="link"
                            onClick={() => setModal({ kind: 'detail', id: m.id })}
                          >
                            {m.title} · {m.location} →
                          </button>
                        ))}
                      </div>
                    )}
                    {hidden ? (
                      <p className="review-note">
                        {i.moderation === 'Pending'
                          ? 'Waiting for admin review. Your report is private.'
                          : 'Declined by the admin. This report is hidden.'}
                      </p>
                    ) : (
                      !incoming.length && <p>Waiting for responses</p>
                    )}
                    {i.status === 'Open' && (
                      <button
                        className="link"
                        onClick={() => setModal({ kind: 'withdraw', id: i.id })}
                      >
                        Withdraw report
                      </button>
                    )}
                  </>
                )}
                {incoming
                  .filter((c) => i.status !== 'Reserved' || c.state === 'Approved')
                  .map((c) => (
                    <Request key={c.id} claim={c} setModal={setModal} />
                  ))}
              </div>
            )
          })}
        </section>
        <section>
          <h2>
            <Inbox />
            My requests
          </h2>
          {!outgoing.length && (
            <p className="sub">Claims and responses you submit will appear here.</p>
          )}
          {outgoing.map((c) => (
            <div className="box" key={c.id}>
              <Request claim={c} setModal={setModal} />
            </div>
          ))}
        </section>
      </div>
    </>
  )
}
