'use client'
import { useState } from 'react'
import Image from 'next/image'
import { ArrowDown, ArrowUp, Eye, ImagePlus, FileText, Megaphone, Monitor, PencilLine, Plus, Smartphone, SquareMousePointer, Trash2, Type, X } from 'lucide-react'
import { AudiencePicker, describeAudience } from './audience'
import { useAction, useData } from '@/lib/data'
import { FlowButton } from './flow'
import { announcementLabel, linkAllowed, type Publication, type Audience, type AudienceOptions } from '@/lib/announcement'
import { Dialog, DialogContent, DialogTitle, DialogTrigger, DialogDescription } from './ui/dialog'
import { useToast } from './toast'
import { PublicationBody } from './publication'
import { MessageEditor } from './message-editor'
import { readPhoto } from './message-document'


const parts = {
  cover: ['Обложка', ImagePlus],
  title: ['Заголовок', Type],
  message: ['Сообщение', PencilLine],
  buttons: ['Кнопки', SquareMousePointer],
} as const

type Draft = { id: string; title: string; content: Publication }
type EditorProps = { news?: boolean; draft?: Draft }

function Composer({ close, news, draft }: EditorProps & { close: () => void }) {
  const toast = useToast()
  const kind = news ? 'update' : 'broadcast'
  const [caption, rename] = useState(draft?.content.label || announcementLabel(!!news))
  const [audience, change] = useState<Audience>({mode:'everyone'})
  const options = useData<AudienceOptions>('/api/admin/audience', 60000, !news)
  const recipients = describeAudience(audience, options.data)
  const [telegram, sendToTelegram] = useState(false)
  const [requestId] = useState(() => crypto.randomUUID())
  const [title, setTitle] = useState(draft?.title || '')
  const [content, set] = useState<Publication>(draft?.content ?? { order:['cover','title','message','buttons'], message:[], buttons:[] })
  const label = caption.trim()
  const payload = { kind, title, content: { ...content, label }, telegram, requestId, ...(!news && { audience }), ...(draft && {action:"edit"}) }
  const { order, cover, buttons } = content
  const [mobile, phone] = useState(false)
  const [loading, load] = useState(false)
  const [preview, show] = useState(false)
  const [discard, ask] = useState(false)
  const send = useAction(() => {
    close()
    toast(telegram ? 'Опубликовано в ХАБе. Итог отправки в Telegram появится в логах.' : 'Опубликовано в ХАБе')
  })
  const dirty = draft ? title !== draft.title || content !== draft.content || caption !== (draft.content.label || announcementLabel(true)) : !!(audience.mode !== "everyone" || telegram || label !== announcementLabel(kind === 'update') || title || content.message.length || cover || buttons.length)
  function leave() {
    if (!send.isPending) {
      if (dirty || loading) ask(true)
      else close()
    }
  }
  function move(i: number, step: number) {
    const next = [...order]
    next.splice(i+step,0,...next.splice(i,1))
    set({ ...content, order:next })
  }
  async function upload(file: File) {
    load(true)
    try {
      const photo = await readPhoto(file)
      set(old=>({...old,cover:{...photo,caption:old.cover?.caption || ''}}))
    } catch {toast('Выбери PNG, JPG, WebP или GIF до 15 МБ')}
    finally {load(false)}
  }
  function check() {
    const editor=document.querySelector<HTMLElement>('.letter-body')!
    if (!news && !recipients) return toast('Выбери поток или подписки')
    if (!label) return toast('Добавь подпись над заголовком')
    if (!title.trim()) return toast('Добавь заголовок')
    const text=editor.innerText.trim()
    if (!text || text.length>6000) return toast('Добавь текст до 6000 символов')
    if (editor.querySelectorAll('img').length + Number(!!cover)>12) return toast('До 12 изображений вместе с обложкой')
    if (buttons.some(b=>!b.label.trim() || !linkAllowed(b.href.trim()))) return toast('Проверь названия кнопок и адреса ссылок')
    if (new Blob([JSON.stringify(payload)]).size>4_000_000)
      return toast('Публикация больше 4 МБ. Уменьши размер изображений.')
    show(true)
  }
  const card=<PublicationBody content={payload.content} title={title.trim()} update={kind==='update'}/>
  const fields={
    cover:<>
      <div className="letter-media">
        {cover && <Image src={cover.src} width={90} height={56} unoptimized alt="Обложка"/>}
        <label className="secondary-button"><ImagePlus size={16}/>{cover?'Заменить':'Добавить обложку'}
          <input type="file" aria-label="Обложка" className="sr-only" disabled={loading} accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f);e.target.value=''}}/>
        </label>
        {cover?<button aria-label="Убрать обложку" disabled={loading} onClick={()=>set({...content,cover:undefined})}><X size={17}/></button>:<small>Необязательно</small>}
      </div>
      {cover && <input aria-label="Подпись к обложке" maxLength={180} placeholder="Подпись к обложке" value={cover.caption}
        onChange={e=>set({...content,cover:{...cover,caption:e.target.value}})}/>}
    </>,
    title:<input maxLength={90} aria-label="Заголовок" placeholder="Например, фоны для служения" value={title} onChange={e=>setTitle(e.target.value)}/>,
    message:<MessageEditor initial={content.message} change={message=>set(old=>({...old,message}))} busy={loading} loading={load}/>,
    buttons:<>
      {buttons.map((b,i)=><div className="letter-link" key={i}>
        <input aria-label="Название кнопки" placeholder="Название кнопки" maxLength={60} value={b.label}
          onChange={e=>set({...content,buttons:buttons.map((v,j)=>i===j?{...b,label:e.target.value}:v)})}/>
        <input aria-label="Ссылка кнопки" placeholder="https://…" type="url" maxLength={2048} value={b.href}
          onChange={e=>set({...content,buttons:buttons.map((v,j)=>i===j?{...b,href:e.target.value.trim()}:v)})}/>
        <button aria-label="Удалить кнопку" onClick={()=>set({...content,buttons:buttons.filter((_,j)=>i!==j)})}><Trash2 size={16}/></button>
      </div>)}
      <button className="letter-add" disabled={buttons.length>=10} onClick={()=>set({...content,buttons:[...buttons,{label:'',href:''}]})}>
        <Plus size={16}/>Добавить кнопку</button>
    </>,
  }
  return <DialogContent className="letter-editor" showCloseButton={false} aria-describedby={undefined}
    onOpenAutoFocus={e=>{e.preventDefault();(e.currentTarget as HTMLElement).focus()}}
    onPointerDownOutside={e=>{e.preventDefault();leave()}}
    onEscapeKeyDown={e=>{e.preventDefault();if(!document.querySelector('.letter-context'))leave()}}>
    <div className="letter-head">
      <DialogTitle>{draft?'Редактировать новость':news?'Новая статья':'Рассылка'}</DialogTitle>
      <button className="accent-button" disabled={loading || send.isPending} onClick={check}><Eye size={16}/>{loading?'Загрузка…':'Предпросмотр'}</button>
      <button aria-label="Закрыть редактор" onClick={leave}><X size={19}/></button>
    </div>
    <div className="letter-work">
      <section className="letter-stage">
        <div className="between">
          <span>Как увидит пользователь</span>
          <div className="letter-toggle">
            <button aria-label="Компьютер" aria-pressed={!mobile} onClick={()=>phone(false)}><Monitor size={17}/></button>
            <button aria-label="Телефон" aria-pressed={mobile} onClick={()=>phone(true)}><Smartphone size={17}/></button>
          </div>
        </div>
        <div className="notice-card" data-tone={kind} data-rich data-mobile={mobile}>
          {card}{!news && <><button disabled className="accent-button">Прочитано</button><button disabled className="notice-secondary">Позже</button></>}
        </div>
        <small>ХАБ · Личный кабинет</small>
      </section>
      <div className="letter-fields">
        {!news && <AudiencePicker rule={audience} change={change} options={options.data} error={options.error?.message}/>}
        <section className="letter-block">
          {!news && <button type="button" className="letter-telegram" role="switch" aria-checked={telegram}
            onClick={() => sendToTelegram(!telegram)}>Отправить также в Telegram<span /></button>}
          <label>Подпись над заголовком
            <input maxLength={60} value={caption} onChange={event => rename(event.target.value)} />
          </label>
        </section>
        <p className="letter-hint">До 6 000 символов, 12 изображений и 10 кнопок. Общий размер до 4 МБ.</p>
        {order.map((key,i)=>{
          const [name,Icon]=parts[key]
          return <section className="letter-block" key={key}>
            <div className="letter-label"><Icon size={17}/>{name}
              <div>
                {i>0&&<button aria-label={name+' выше'} onClick={()=>move(i,-1)}><ArrowUp size={16}/></button>}
                {i<3&&<button aria-label={name+' ниже'} onClick={()=>move(i,1)}><ArrowDown size={16}/></button>}
              </div>
            </div>
            {fields[key]}
          </section>
        })}
        {!news && !dirty && <FlowButton entry="broadcast" secondary label="Файлы и рассылка по потокам в Telegram" />}
      </div>
    </div>
    <Dialog open={preview} onOpenChange={v=>{if(!send.isPending)show(v)}}>
      <DialogContent className="letter-mini letter-confirm">
        <DialogTitle>Предпросмотр</DialogTitle>
        <DialogDescription>{news ? 'Новость увидят все пользователи ХАБа.' :
          recipients + (telegram ? ' · ХАБ и Telegram' : ' · Только ХАБ')}</DialogDescription>
        <div className="notice-card" data-tone={kind} data-rich>{card}</div>
        <button className="accent-button" disabled={send.isPending} onClick={()=>send.mutate({path:draft?'/api/admin/news/'+draft.id:'/api/admin/announcements',body:payload})}>
          {send.isPending?'Публикация…':draft?'Сохранить изменения':news?'Опубликовать новость':telegram?'Отправить в ХАБ и Telegram':'Отправить в ХАБ'}</button>
        <button disabled={send.isPending} onClick={()=>show(false)}>К редактированию</button>
        {send.error && <p role="alert">{send.error.message}</p>}
      </DialogContent>
    </Dialog>
    <Dialog open={discard} onOpenChange={ask}>
      <DialogContent className="letter-mini">
        <DialogTitle>Закрыть редактор?</DialogTitle>
        <DialogDescription>Текст и изображения не сохранятся.</DialogDescription>
        <button className="accent-button" onClick={()=>ask(false)}>Продолжить работу</button>
        <button onClick={close}>Удалить черновик</button>
      </DialogContent>
    </Dialog>
  </DialogContent>
}

export function Publish({disabled=false,news,draft}:EditorProps & {disabled?:boolean}) {
  const [open,set]=useState(false)
  return <Dialog open={open} onOpenChange={v=>{if(v)set(true)}}>
    <DialogTrigger className={news && !draft ? 'news-format' : 'secondary-button'} disabled={disabled}>
      {draft ? <><PencilLine size={16}/>Редактировать</> : news ?
        <><FileText size={22}/><span>Написать статью<small>Текст, картинки и ссылки на одной странице</small></span></> :
        <><Megaphone size={18}/>Рассылка</>}
    </DialogTrigger>
    {open&&<Composer news={news} draft={draft} close={()=>set(false)}/>}
  </Dialog>
}
