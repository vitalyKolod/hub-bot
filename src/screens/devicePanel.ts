import { InlineKeyboard } from 'grammy'
import { packCb } from '../core/callback.js'

type Device = { id: string; name: string; flowNumber: number }
type Reservation = { assignedFlowNumber?: number | null; deviceCount?: number | null }
type Request = { action: string; deviceId?: string | null; replacesDeviceId?: string | null; deviceName?: string | null; toFlow?: number | null }

export function deviceGroups(devices: Device[], reservations: Reservation[], primary?: number) {
  const numbers = new Set(devices.map(d => d.flowNumber))
  for (const seat of reservations) if (seat.assignedFlowNumber) numbers.add(seat.assignedFlowNumber)
  if (!numbers.size && primary) numbers.add(primary)
  return [...numbers].sort((a, b) => a - b).map(number => {
    const rows = devices.filter(d => d.flowNumber === number)
    const reserved = reservations.find(r => r.assignedFlowNumber === number)?.deviceCount || 0
    return { number, rows, reserved, total: Math.max(rows.length, reserved, 1) }
  })
}

export function devicePanel(teamId: string, team: string, owner: boolean, groups: ReturnType<typeof deviceGroups>,
  pending: Request[], hasReservation: boolean) {
  const keyboard = new InlineKeyboard()
  let index = 0
  // Only device callbacks precede Back, which the web adapter can filter out.
  function action(label: string, command: string, arg?: string | number) {
    if (!owner) return
    keyboard.text(label, ['dv', command, teamId, arg].filter(v => v !== undefined).join(':')).row()
    return index++
  }
  const flows = groups.map(({ number, rows, reserved, total }) => ({
    number, total,
    devices: rows.map(d => {
      const request = pending.find(r => r.deviceId === d.id || r.replacesDeviceId === d.id)
      return {
        name: d.name,
        notice: request?.action === 'release' ? 'Отказ на проверке' : request?.action === 'move'
          ? 'Перенос в поток №' + request.toFlow : request ? 'Замена на проверке' : undefined,
        replace: !request ? action('Заменить устройство', 'xt', d.id) : undefined,
        release: !request ? action('Отказаться от устройства', 'rc', d.id) : undefined,
      }
    }),
    add: rows.length < total && (reserved || !hasReservation)
      ? action('Добавить устройство', reserved ? 'slot' : 'af', reserved ? number : undefined) : undefined,
    reduce: reserved > 1 ? action('Уменьшить число мест', 'seats', number) : undefined,
  }))
  const extra = !hasReservation && groups.every(g => g.rows.length) ? action(groups.length ? 'Заявка на дополнительное устройство' : 'Добавить устройство', 'af') : undefined
  const requests = pending.filter(r => r.action === 'add').map(r => r.deviceName + ' · поток №' + r.toFlow)
  keyboard.text('◀️ НАЗАД', packCb({ a: 'back' }))
  return { keyboard, panel: { view: 'devices' as const, team, flows, extra, requests } }
}
