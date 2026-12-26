import { useState } from 'react'

const label = (month) =>
  new Date(month + '-01T00:00:00Z').toLocaleString('en', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
export default function Dashboard({ data }) {
  const now = new Date(data.now)
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i)).toISOString().slice(0, 7),
  )
  const [period, select] = useState('')
  const stats = data.stats.filter((s) => !period || s.month === period)
  const trend = months
    .slice(0, 6)
    .reverse()
    .map((month) => ({ month, returned: data.stats.find((s) => s.month === month)?.returned || 0 }))
  const max = Math.max(1, ...trend.map((s) => s.returned))
  return (
    <>
      <div className="line">
        <h1>Campus dashboard</h1>
        <select
          aria-label="Reporting period"
          value={period}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">All time</option>
          {[...new Set([...months, ...data.stats.map((s) => s.month)])].map((m) => (
            <option key={m} value={m}>
              {label(m)}
            </option>
          ))}
        </select>
      </div>
      <p className="sub">
        Returns count completed pickups only.{' '}
        {data.demo && 'Demo totals include sample reports and returns.'}
      </p>
      <div className="totals">
        {[
          ['returned', 'Items returned'],
          ['lost', 'Lost reports'],
          ['found', 'Found reports'],
        ].map(([key, title]) => (
          <div className="box" key={key}>
            {title}
            <strong>{stats.reduce((n, s) => n + s[key], 0)}</strong>
            {period ? label(period) : 'All time'}
          </div>
        ))}
      </div>
      <div className="columns">
        <section className="box">
          <h2>Returns in the last 6 months</h2>
          <div className="chart">
            {trend.map((s) => (
              <div key={s.month}>
                <strong>{s.returned}</strong>
                <div style={{ height: Math.max(2, (s.returned / max) * 150) }} />
                {label(s.month).slice(0, 3)}
              </div>
            ))}
          </div>
        </section>
        <section className="box">
          <h2>Monthly activity</h2>
          <table>
            <thead>
              <tr>
                <th>Month</th>
                <th>Lost</th>
                <th>Found</th>
                <th>Returned</th>
              </tr>
            </thead>
            <tbody>
              {[...new Set([...months.slice(0, 6), ...data.stats.map((s) => s.month)])].map((m) => {
                const s = data.stats.find((row) => row.month === m)
                return (
                  <tr key={m}>
                    <th>{label(m)}</th>
                    <td>{s?.lost || 0}</td>
                    <td>{s?.found || 0}</td>
                    <td>{s?.returned || 0}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      </div>
    </>
  )
}
