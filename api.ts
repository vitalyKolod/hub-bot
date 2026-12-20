import 'dotenv/config'
import { readFileSync } from 'node:fs'
import { connectDB } from './db.js'
import { startApiServer } from './src/api/server.js'
import { ProPresenterStreamModel } from './src/models/ProPresenterStream.js'
import { refreshProductPrices } from './src/services/productPrice.service.js'

async function start() {
  const botToken = process.env.BOT_TOKEN
  if (!botToken) throw new Error('BOT_TOKEN не задан')
  const tlsDir = process.env.HUB_TLS_DIR
  if (tlsDir && (process.env.ALLOW_DEV_AUTH === 'true' || !['true', 'false'].includes(process.env.HUB_WEB_ADMINS_ONLY || '')))
    throw new Error('HTTPS requires explicit access settings and disabled development authentication')
  const tls = tlsDir
    ? { key: readFileSync(tlsDir + '/key.pem'), cert: readFileSync(tlsDir + '/cert.pem') }
    : undefined
  await connectDB()
  await refreshProductPrices()
  await ProPresenterStreamModel.updateMany({ renewalUsd: null }, { $set: { renewalUsd: 45 } }, { timestamps: false })
  startApiServer({
    botToken,
    tls,
    port: Number(process.env.API_PORT || 3001),
    host: process.env.API_HOST || '0.0.0.0',
    allowDevAuth: process.env.ALLOW_DEV_AUTH === 'true',
  })
}

start().catch((error) => {
  console.error('API start failed:', error)
  process.exit(1)
})
