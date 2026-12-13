import { listTeamDevices } from './proPresenterDevice.service.js'
import { ProPresenterStreamModel } from '../models/ProPresenterStream.js'
type Subscription = { status?: string; expiresAt?: Date | null; meta?: any } | undefined
export async function propData(teamId: string, sub: Subscription) {
  const devices = await listTeamDevices(teamId)
  const assignedFlow = Number(sub?.meta?.flowNumber)
  const flowNumbers = devices.length
    ? [...new Set(devices.map((device) => device.flowNumber))]
    : Number.isSafeInteger(assignedFlow) && assignedFlow > 0
      ? [assignedFlow]
      : []
  const streams = flowNumbers.length
    ? await ProPresenterStreamModel.find({ flowNumber: { $in: flowNumbers } })
    : []
  const expiryByFlow = new Map(
    streams.map((stream) => {
      const paidDates = devices
        .filter((device) => device.flowNumber === stream.flowNumber && device.paidThrough)
        .map((device) => new Date(device.paidThrough!))
      const paidUntil = paidDates.sort((a, b) => b.getTime() - a.getTime())[0]
      const teamUntil = assignedFlow === stream.flowNumber ? sub?.expiresAt : null
      return [
        stream.flowNumber,
        paidUntil && (!teamUntil || paidUntil > new Date(teamUntil))
          ? paidUntil
          : teamUntil || stream.expiresAt,
      ] as const
    }),
  )
  const nextExpiry = [...expiryByFlow.values()]
    .filter((date): date is Date => !!date && new Date(date).getTime() > Date.now())
    .sort((a, b) => a.getTime() - b.getTime())[0]
  return {
    devices,
    streams,
    expiryByFlow,
    nextExpiry:
      nextExpiry ||
      (sub?.status === 'active' && sub.expiresAt && sub.expiresAt.getTime() > Date.now()
        ? sub?.expiresAt
        : null),
  }
}
