import { Check, UsersRound, Layers, ListFilter } from 'lucide-react'
import type { Audience, AudienceOptions } from '@/lib/announcement'
import { Choice } from './controls'
import { ProductIcon } from './subscription-card'

const modes = { any: 'Любая из выбранных', all: 'Все выбранные', only: 'Только одна из выбранных, без других' }

export function describeAudience(rule: Audience, options?: AudienceOptions) {
  if (rule.mode === 'everyone') return 'Все пользователи'
  if (!options) return ''
  if (rule.mode === 'stream') {
    const stream = options.streams[rule.service].find(s => s.id === rule.stream)
    return stream ? (rule.service === 'propresenter' ? 'ProPresenter' : 'Яндекс 360') + ' · ' + stream.name : ''
  }
  return rule.products.length ? modes[rule.mode] + ' · ' +
    options.products.filter(p => rule.products.includes(p.id)).map(p => p.name).join(', ') : ''
}

export function AudiencePicker({ rule, change, options, error }: {
  rule: Audience; change: (a: Audience) => void; options?: AudienceOptions; error?: string
}) {
  const streams = rule.mode === 'stream'
  const subs = 'products' in rule
  return <section className="letter-block">
    <div className="letter-label"><ListFilter size={17}/>Получатели</div>
    <div className="audience-tabs">
      <button aria-pressed={rule.mode==='everyone'} onClick={()=>change({mode:'everyone'})}><UsersRound size={15}/>Все</button>
      <button aria-pressed={streams} onClick={()=>change({mode:'stream',service:'propresenter',stream:''})}>По потоку</button>
      <button aria-pressed={subs} onClick={()=>change({mode:'any',products:[]})}><Layers size={15}/>По подпискам</button>
    </div>
    {rule.mode !== 'everyone' && !options && <small>{error || 'Загрузка…'}</small>}
    {streams && options && <>
      <div className="audience-products">
        {(['propresenter','yandex_360'] as const).map(service=><button key={service} aria-pressed={rule.service===service}
          onClick={()=>change({...rule,service,stream:''})}><ProductIcon id={service}/>{service==='propresenter'?'ProPresenter':'Яндекс 360'}</button>)}
      </div>
      {options.streams[rule.service].length ? <Choice label="Выбери поток" value={rule.stream}
        options={Object.fromEntries(options.streams[rule.service].map(s=>[s.id,s.name]))}
        change={stream=>change({...rule,stream})}/> : <small>Нет потоков</small>}
    </>}
    {subs && options && <>
      <Choice label="Активные подписки" options={modes} value={rule.mode}
        change={mode=>change({...rule,mode:mode as keyof typeof modes})}/>
      <div className="between audience-presets">
        <button onClick={()=>change({...rule,products:options.products.map(p=>p.id)})}>Все подписки</button>
        <button onClick={()=>change({...rule,products:options.products.filter(p=>p.content).map(p=>p.id)})}>Контент для экранов</button>
      </div>
      <div className="audience-products">
        {options.products.map(({id,name})=>{
          const active=rule.products.includes(id)
          return <button key={id} aria-pressed={active} onClick={()=>change({...rule,products:active?
            rule.products.filter(p=>p!==id):[...rule.products,id]})}>
            <ProductIcon id={id}/>{name}{active && <Check size={15}/>}
          </button>
        })}
      </div>
    </>}
  </section>
}
