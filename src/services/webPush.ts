import mongoose from 'mongoose'
import * as webPush from 'web-push'

const Device = mongoose.model('HubPushDevice', new mongoose.Schema({
  uid: { type: Number, required: true, index: true },
  endpoint: { type: String, required: true, unique: true },
  p256dh: { type: String, required: true },
  auth: { type: String, required: true },
}))

const { VAPID_SUBJECT: subject, VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = process.env
const vapidDetails = subject && publicKey && privateKey ? { subject, publicKey, privateKey } : undefined
export const pushKey = vapidDetails?.publicKey

export async function registerDevice(uid: number, body: { endpoint?: string; keys?: { auth: string; p256dh: string }; remove?: boolean }) {
  const endpoint = body?.endpoint
  if (typeof endpoint !== 'string' || endpoint.length > 4096 || !URL.canParse(endpoint)) return false
  const url = new URL(endpoint)
  const trusted = ['fcm.googleapis.com', 'jmt17.google.com', 'updates.push.services.mozilla.com', 'web.push.apple.com']
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !(trusted.includes(url.hostname) || url.hostname.endsWith('.notify.windows.com') ||
        url.hostname.endsWith('.push.apple.com'))) return false
  if (body.remove) {
    await Device.deleteOne({ uid, endpoint })
    return true
  }
  const keys = body.keys
  if (!pushKey || !keys || typeof keys.auth !== 'string' || typeof keys.p256dh !== 'string' ||
      !/^[\w-]{22}$/.test(keys.auth) || !/^[\w-]{87}$/.test(keys.p256dh)) return false
  await Device.updateOne({ endpoint }, { uid, auth: keys.auth, p256dh: keys.p256dh }, { upsert: true })
  return true
}

export async function notifyDevices(uid: number | number[] | null, title: string, href: string) {
  if (!vapidDetails) return
  const cursor = Device.find(uid === null ? {} : { uid: Array.isArray(uid) ? { $in: uid } : uid }).lean().cursor()
  await cursor.eachAsync(async device => {
    const { endpoint, p256dh, auth } = device
    try {
      await webPush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify({ title, href }),
        { vapidDetails, timeout: 8000, TTL: 3600 })
    } catch (error) {
      if (error instanceof webPush.WebPushError && [404, 410].includes(error.statusCode))
        await Device.deleteOne({ _id: device._id, auth })
      else console.warn('Push delivery failed')
    }
  }, { parallel: 6 })
}
