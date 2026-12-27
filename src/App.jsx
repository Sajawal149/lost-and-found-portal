import Moderation from './Moderation'
import Dashboard from './Dashboard'
import Activity from './Activity'
import Dialogs from './Dialogs'
import './App.css'
import { useState, useEffect, useCallback } from 'react'
import {
  Compass,
  ChartNoAxesColumn,
  History,
  Bookmark,
  Plus,
  UserRound,
  ShieldCheck,
} from 'lucide-react'
import Browse, { Grid } from './Browse'

async function api(path, data) {
  const response = await fetch(
    '/api/' + path,
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Portal': '1' },
          body: JSON.stringify(data),
        }
      : {},
  )
  const result = await response.json()
  if (!response.ok)
    throw Object.assign(new Error(result.error || 'Please try again.'), { status: response.status })
  return result
}

export default function App() {
  const [page, setPage] = useState(location.hash.slice(1) || 'browse')
  const [data, setData] = useState(null)
  const [modal, setModal] = useState(null)
  const [error, setError] = useState('')
  const refresh = useCallback(async () => {
    try {
      const next = await api('portal')
      setData(next)
      setError('')
      return next
    } catch {
      setError('Could not load the portal. Please retry.')
    }
  }, [])
  useEffect(() => {
    function navigate() {
      setPage(location.hash.slice(1) || 'browse')
      setModal(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    window.addEventListener('focus', refresh)
    const first = setTimeout(refresh, 0)
    const timer = setInterval(() => {
      if (!document.hidden) refresh()
    }, 30000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
      window.removeEventListener('hashchange', navigate)
      window.removeEventListener('focus', refresh)
    }
  }, [refresh])
  const items = data?.items.filter((i) => !i.returned && i.moderation === 'Approved') || []
  const grid = {
    items,
    open: (item) => setModal({ kind: 'detail', id: item.id }),
    save: async (item) => {
      try {
        await api('save/' + item.id, { saved: !item.saved })
        await refresh()
      } catch (e) {
        setError(e.message)
      }
    },
  }
  const pending = data?.claims.filter((c) => c.incoming && c.state === 'Pending').length
  return (
    <>
      <a
        href="#main"
        className="skip"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main').focus()
        }}
      >
        Skip to content
      </a>
      <header>
        <div className="wrap">
          <a href="#browse" className="brand">
            <img src="/favicon.svg" alt="" />
            Campus<span>Find</span>
          </a>
          <nav>
            {[
              ['browse', 'Browse items', Compass],
              ['dashboard', 'Dashboard', ChartNoAxesColumn],
              ['activity', 'My activity', History],
            ].map(([id, label, Icon]) => (
              <a key={id} href={'#' + id} aria-current={page === id ? 'page' : undefined}>
                <Icon />
                {label}
                {id === 'activity' && pending > 0 && <b>{pending}</b>}
              </a>
            ))}
          </nav>
          <div className="row actions">
            <a
              href="#saved"
              className="saved"
              aria-label="Saved items"
              aria-current={page === 'saved' ? 'page' : undefined}
            >
              <Bookmark size={21} />
            </a>
            <button
              className="signin"
              aria-label={data?.username || 'Sign in'}
              onClick={() => setModal({ kind: 'auth' })}
            >
              <UserRound size={19} />
              <span>{data?.username || 'Sign in'}</span>
            </button>
            <button className="primary" onClick={() => setModal({ kind: 'report' })}>
              <Plus size={20} />
              Report item
            </button>
          </div>
        </div>
      </header>
      <main className="wrap" id="main" tabIndex="-1">
        {data?.admin && page !== 'review' && (
          <a className="admin-link" href="#review">
            <ShieldCheck size={18} /> Review listings{' '}
            <strong>{data.queue.filter((i) => i.moderation === 'Pending').length} pending</strong>
          </a>
        )}
        {error && (
          <div role="alert">
            {error} <button onClick={refresh}>Retry</button>
          </div>
        )}
        {!data ? (
          !error && <p>Loading items…</p>
        ) : page === 'review' && data.admin ? (
          <Moderation
            queue={data.queue}
            moderate={async (item, action) => {
              await api('moderate/' + item.id, { action, expected: item.moderation })
              await refresh()
            }}
          />
        ) : page === 'dashboard' ? (
          <Dashboard data={data} />
        ) : page === 'activity' ? (
          <Activity data={data} setModal={setModal} />
        ) : page === 'saved' ? (
          <>
            <h1>Saved items</h1>
            <Grid {...grid} items={items.filter((i) => i.saved)} />
            {!items.some((i) => i.saved) && <p>Use the bookmark on any listing to save it here.</p>}
          </>
        ) : (
          <Browse {...grid} />
        )}
      </main>
      {data && modal && (
        <Dialogs
          modal={modal}
          setModal={setModal}
          data={data}
          submit={async (path, values) => {
            const result = await api(path, values)
            if (result.recoveryCode) {
              void refresh()
              return result
            }
            const next = await refresh()
            if (path === 'auth' && values.action === 'login' && next?.username && !next.hasRecovery) {
              return { setup: true }
            }
            setModal(null)
            if (path !== 'auth') location.hash = 'activity'
          }}
        />
      )}
      <footer className="wrap">
        CampusFind {data?.demo && ' · Demo includes sample listings and statistics'}
      </footer>
    </>
  )
}
