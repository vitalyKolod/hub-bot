import { Cloud, HardDrive, MonitorPlay, BookOpen, Info } from 'lucide-react'
import { ProductIcon } from './subscription-card'

export type CampusView = {
  header: string[]
  rows: string[]
  usage?: { gb: number; limit: number }
}

export function CampusSummary({ data }: { data: CampusView }) {
  const { header, rows, usage } = data
  return <section className="record-card wrap-anywhere">
    <div className="record-heading">
      <ProductIcon id="propresenter" />
      <div className="min-w-0"><strong>{header[1]}</strong><small className="block">{header[0]} · {header[2]}</small></div>
    </div>
    <div className="divide-y divide-white/10">
      {rows.map((row, i) => {
        const used = row.startsWith('▰') || row.startsWith('▱')
        const Icon = /^(Presenter|Устройства|Local)/.test(row) ? MonitorPlay : row.startsWith('Cloud') ? Cloud :
          /ГБ|Хранилище/.test(row) ? HardDrive : /перевод|бессрочно/.test(row) ? BookOpen : Info
        return <div key={i} className="flex items-start gap-3 py-3 text-sm">
          <Icon className="mt-0.5 shrink-0 text-neutral-400" size={16}/>
          {used && usage ? <div className="flex-1">
            <div className="mb-2">{row.slice(10).trim()}</div>
            <progress className="block h-2 w-full accent-orange-400" value={Math.min(usage.gb, usage.limit || 1)}
              max={usage.limit || 1} aria-label="Использовано хранилища"/>
          </div> : <span className={row.startsWith('Превышение') ? 'text-orange-300' : undefined}>{row}</span>}
        </div>
      })}
    </div>
  </section>
}

const labels: Record<string, string[]> = {
  cloud: ['Количество мест'], presenter: ['Количество мест'], seats: ['Оплаченные места'],
  register: ['Название устройства', 'Идентификатор'],
  bible: ['Название перевода', 'Количество лицензий'], editor: ['Название устройства', 'Идентификатор'],
  usage: ['Использовано, ГБ'], rate: ['Цена за место, $'], approve: ['Цена лицензии, $'],
  extra: ['Количество дополнительных мест', 'Сумма закупки, $'], manager: ['Telegram ID'], billing: ['Telegram ID'],
  cancel: ['Причина отказа'],
}
export function CampusFields({ action, space }: { action: string; space: boolean }) {
  const fields = [...(labels[action] || ['Ответ'])]
  if (action === 'editor' && space) fields.push('Пространство команды')
  return <>{fields.map(label => <label key={label} className="field">{label}
    <input required name="text" maxLength={80} pattern="[^|]+" autoComplete="off"
      inputMode={/Количество|места|Telegram/.test(label) ? 'numeric' : /ГБ|\$/.test(label) ? 'decimal' : 'text'}/>
  </label>)}</>
}
