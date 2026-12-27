import express from 'express'
import app from '../server/cloud.js'
if (process.env.VERCEL_ENV === 'production' || !process.env.CAMPUS_KEY)
  throw Error('Requires a preview environment')
app.use(express.static('dist'))
const server = app.listen(Number(process.env.PORT || 5021), '127.0.0.1', () =>
  console.log('Preview ready', server.address().port),
)
