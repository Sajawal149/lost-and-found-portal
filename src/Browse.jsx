import { useState } from 'react'
import {
  Search,
  MapPin,
  Clock3,
  Bookmark,
  SlidersHorizontal,
  ChevronDown,
  LayoutGrid,
  CircleHelp,
  CircleCheck,
  Package,
  X,
} from 'lucide-react'
import { categories } from '../categories'

function ago(time) {
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60000))
  if (!minutes) return 'Just now'
  const [n, u] =
    minutes < 60
      ? [minutes, 'min']
      : minutes < 1440
        ? [Math.floor(minutes / 60), 'hour']
        : [Math.floor(minutes / 1440), 'day']
  return n + ' ' + u + (n > 1 ? 's' : '') + ' ago'
}

export function Photo({ item }) {
  return item.photo ? (
    <img alt={item.title} src={'/api/photo/' + item.id} loading="lazy" />
  ) : (
    <div className="placeholder">
      <Package size={48} />
      {item.category}
    </div>
  )
}
export function Badge({ item }) {
  const text = item.status === 'Open' ? item.type : item.status
  return <span className={'badge ' + text}>{text}</span>
}

export function Grid({ items, open, save }) {
  return (
    <div className="grid">
      {items.map((item) => (
        <article key={item.id}>
          <button className="card" onClick={() => open(item)}>
            <div className="photo">
              <Photo item={item} />
              <Badge item={item} />
            </div>
            <div className="info">
              <strong>{item.title}</strong>
              <div className="meta">
                <span>
                  <MapPin />
                  {item.location}
                </span>
                <span>
                  <Clock3 />
                  {ago(item.created)}
                </span>
              </div>
            </div>
          </button>
          <button
            className="bookmark"
            aria-label={(item.saved ? 'Unsave ' : 'Save ') + item.title}
            aria-pressed={!!item.saved}
            onClick={() => save(item)}
          >
            <Bookmark size={18} fill={item.saved ? 'currentColor' : 'none'} />
          </button>
        </article>
      ))}
    </div>
  )
}

export default function Browse({ items, open, save }) {
  const [type, setType] = useState('All items')
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState(false)
  const [category, setCategory] = useState('')
  const [location, setLocation] = useState('')
  const [order, setOrder] = useState('Newest first')
  const words = search.toLowerCase().trim().split(/\s+/)
  const filtered = items.filter(
    (i) =>
      (type === 'All items' || i.type === type) &&
      (!category || i.category === category) &&
      (!location || i.location === location) &&
      words.every((word) =>
        [i.title, i.location, i.category, i.description].join(' ').toLowerCase().includes(word),
      ),
  )
  if (order === 'Oldest first') filtered.reverse()
  if (order === 'Item name') filtered.sort((a, b) => a.title.localeCompare(b.title))
  const clear = () => {
    setCategory('')
    setLocation('')
    setSearch('')
    setType('All items')
  }
  return (
    <>
      <section className="hero">
        <div className="art" />
        <div className="intro">
          <h1>
            Campus Lost &amp; <em>Found</em>
          </h1>
          <p>Find what you lost. Return what you found.</p>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault()
              document.getElementById('listings').scrollIntoView({ block: 'start' })
            }}
          >
            <Search size={22} />
            <input
              aria-label="Search listings"
              type="search"
              placeholder="Search items or locations…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button className="primary">Search</button>
          </form>
        </div>
      </section>
      <section id="listings" aria-label="Browse items">
        <div className="toolbar">
          <div className="row tabs">
            {[
              ['All items', LayoutGrid],
              ['Lost', CircleHelp],
              ['Found', CircleCheck],
            ].map(([label, Icon]) => (
              <button key={label} aria-pressed={type === label} onClick={() => setType(label)}>
                <Icon />
                {label}
              </button>
            ))}
          </div>
          <div className="row tools">
            <button
              className="outline"
              aria-expanded={filters}
              onClick={() => setFilters(!filters)}
            >
              <SlidersHorizontal />
              Filters{(category || location) && ' •'}
            </button>
            <label className="sort">
              <select aria-label="Sort by" value={order} onChange={(e) => setOrder(e.target.value)}>
                <option>Newest first</option>
                <option>Oldest first</option>
                <option>Item name</option>
              </select>
              <ChevronDown />
            </label>
          </div>
        </div>
        {filters && (
          <div className="row filters">
            <select
              aria-label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            >
              <option value="">All locations</option>
              {[...new Set(items.map((i) => i.location))].sort().map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <button onClick={clear}>Reset</button>
          </div>
        )}
        {(search || category || location) && (
          <div className="row results" aria-live="polite">
            {filtered.length} results{' '}
            <button onClick={clear}>
              <X size={15} />
              Clear search & filters
            </button>
          </div>
        )}
        <Grid items={filtered} open={open} save={save} />
        {!filtered.length && (
          <div className="empty">
            <Search />
            <h2>No matching items</h2>Try another search or report an item.
          </div>
        )}
      </section>
    </>
  )
}
