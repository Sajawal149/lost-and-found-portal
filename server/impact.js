export function impact(db) {
  return db
    .prepare(
      `WITH events AS (
 SELECT created AS time,type AS event FROM items WHERE status!='Withdrawn'
 UNION ALL SELECT returned,'Returned' FROM items WHERE returned IS NOT NULL AND status='Returned')
 SELECT strftime('%Y-%m',time/1000,'unixepoch') AS month,
 sum(event='Lost') AS lost,sum(event='Found') AS found,sum(event='Returned') AS returned
 FROM events GROUP BY month ORDER BY month DESC`,
    )
    .all()
}
