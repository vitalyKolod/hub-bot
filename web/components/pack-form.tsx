import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Archive, ImagePlus, RefreshCw, Pencil, Plus, Send, Settings2, Trash2, X } from 'lucide-react'
import { api } from '@/lib/api'
import { post } from '@/lib/data'
import { packProductIcon, packCategoryIcon, packTopicIcon } from './pack-icons'
import { Choice, Confirm } from './controls'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Input } from './ui/input'
import { Progress } from './ui/progress'
import { useToast } from './toast'
import { Media, type Library, type Pack, type PackLink } from './content-library'

const base = '/api/admin/library'
type RecordId = { id: string; version: string }
type Props = { data: Library; pack?: Pack; done: (draft: boolean) => void }
function valid(link: PackLink) {
  if (!link.label.trim() || !URL.canParse(link.url)) return false
  const url = new URL(link.url)
  return url.protocol === 'https:' && !url.username && !url.password
}
function ready(pack: Pack, data: Library) {
  const group = data.groups.find(g => g.product === pack.product)
  return !!(pack.mime && pack.title && pack.categories.length && pack.links.length && pack.links.every(valid) &&
    group?.chat && group.topics.some(t => t.name === pack.topic && t.thread))
}
function deliver(item: RecordId) {
  return post(base + '/' + item.id + '/deliver', { version: item.version })
}
function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all([base,'/api/library'].map(path => client.invalidateQueries({ queryKey: [path] })))
}

export function BufferTools({ data }: { data: Library }) {
  const refresh = useRefresh()
  const [sent, update] = useState(0)
  const list = data.packs.filter(p => p.draft && ready(p, data))
  const toast = useToast()
  const send = useMutation({
    mutationFn: async () => {
      update(0)
      for (const [i, pack] of list.entries()) {
        await deliver(pack)
        update(i + 1)
      }
    },
    onSuccess: () => toast('Паки опубликованы'),
    onError: error => toast(error.message),
    onSettled: async () => { await refresh() },
  })
  return <div className="buffer-tools">
    <span>{send.isPending ? 'Отправлено ' + sent + ' из ' + list.length : 'Готовы к отправке · ' + list.length}</span>
    <Confirm title="Отправить готовые паки?" description="Каждый пак появится в своей теме Telegram и в библиотеке."
      run={() => send.mutate()}>
      <button className="accent-button" disabled={!list.length || send.isPending}><Send size={16}/>Отправить все</button>
    </Confirm>
  </div>
}

export function PackForm(props: Props) {
  const [open, toggle] = useState(false)
  const [busy, lock] = useState(false)
  const pack = props.pack
  return <Dialog open={open} onOpenChange={v => { if (!busy) toggle(v) }}>
    <DialogTrigger className={pack ? 'pack-mark pack-edit' : 'accent-button'}
      aria-label={pack ? 'Изменить «' + (pack.title || 'Черновик') + '»' : 'Добавить пак'}>
      {pack ? <Pencil size={17}/> : <><Plus size={17}/>Добавить пак</>}
    </DialogTrigger>
    {pack?.draft && <button className="draft-status" onClick={() => toggle(true)}>
      {ready(pack,props.data) ? 'Готов к отправке' : 'Продолжить заполнение'}</button>}
    <DialogContent className="pack-dialog pack-editor" aria-describedby={undefined} showCloseButton={!busy}>
      <Editor {...props} lock={lock} close={() => toggle(false)}/>
    </DialogContent>
  </Dialog>
}

function Editor({ data, pack, done, lock, close }: Props & { lock: (busy: boolean) => void; close: () => void }) {
  const [original] = useState(pack)
  const [title, name] = useState(pack?.title ?? '')
  const [product, choose] = useState(pack?.product ?? '')
  const [topic, select] = useState(pack?.topic ?? '')
  const [tags, setTags] = useState(pack?.categories ?? [])
  const [links, set] = useState<PackLink[]>(pack?.links.length ? pack.links : [{label:'Источник',url:''},{label:'Скачать',url:''}])
  const [file, pick] = useState<File>()
  const [url, show] = useState('')
  const [warning, warn] = useState('')
  const [progress, update] = useState(0)
  const group = data.groups.find(g => g.product === product)
  const target = group?.topics.find(t => t.name === topic)
  const hasCover = !!(file || original?.mime)
  const editing = original && !original.draft
  const used = links.filter(l => l.url.trim())
  const validLinks = used.length && used.every(valid) && new Set(used.map(l => l.url.trim())).size === used.length
  const canSend = title.trim() && (file || original?.mime) && tags.length && validLinks && target &&
    (editing || (group?.chat && target.thread)) && !warning
  const refresh = useRefresh()
  const toast = useToast()
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  function attach(f?: File) {
    if (!f) return
    if (!['image/gif','image/jpeg','image/png','video/mp4','image/webp','video/webm'].includes(f.type) ||
        !f.size || f.size > 50 * 1024 * 1024) return warn('Выбери GIF, JPG, PNG, MP4, WebP или WebM до 50 МБ')
    warn('')
    pick(f)
    show(URL.createObjectURL(f))
    if (!title) name(f.name.replace(/\.[^.]+$/, '').slice(0,100))
  }
  const save = useMutation({
    mutationFn: async (action: 'save'|'discard'|'send') => {
      lock(true)
      if (action === 'discard' && original) return post(base + '/' + original.id + '/discard', { version: original.version })
      const upload = crypto.randomUUID()
      const size = 3 * 1024 * 1024
      if (file) for (let offset = 0; offset < file.size; offset += size) {
        const part = file.slice(offset, offset + size)
        await api(base + '/uploads/' + upload + '/' + offset / size, {
          method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: part,
        })
        update(Math.floor((offset + part.size) / file.size * 100))
      }
      const result = await post<RecordId>(original ? base + '/' + original.id + '/edit' : base, {
        title, product, topic, categories: tags, links: action === 'save' && !editing ? links.filter(l => l.url || (l.label && !['Источник','Скачать'].includes(l.label))) : used,
        version: original?.version, file: file && { upload, size: file.size, name: file.name },
      })
      if (action === 'send') {
        try { await deliver(result) }
        catch (error) {
          close()
          done(true)
          toast(error instanceof Error ? error.message : 'Пак остался в буфере')
          return false
        }
      }
      return true
    },
    onSuccess: (ok, action) => {
      if (ok === false) return
      const draft = action !== 'send' && !editing
      toast(action === 'discard' ? 'Черновик удалён' : editing ? 'Изменения сохранены' : draft ? 'В буфере' : 'Отправлено в Telegram и библиотеку')
      done(draft)
      close()
    },
    onSettled: async () => { lock(false); await refresh() },
  })
  return <>
    <DialogTitle>{editing ? 'Изменить пак' : original ? 'Черновик' : 'Новый пак'}</DialogTitle>
    <div className="pack-fields">
      <div className="pack-controls">
        <fieldset><legend>Группа</legend><div className="pack-chips">{data.groups.map(g =>
          <button key={g.product} aria-pressed={product === g.product} onClick={() => { choose(g.product); if (product !== g.product) select(g.topics.length === 1 ? g.topics[0].name : '') }}>{packProductIcon(g.product)}{g.name}</button>)}</div></fieldset>
        <fieldset><legend>Тема</legend><div className="pack-chips">{group?.topics.length ? group.topics.map(t =>
          <button key={t.name} aria-pressed={topic === t.name} onClick={() => select(t.name)}>{packTopicIcon(t.name)}{t.name}</button>)
          : <small>{group ? 'Добавь тему в настройках' : 'Сначала выбери группу'}</small>}</div>
          {topic && !target && <small>Тема «{topic}» недоступна. Выбери другую тему.</small>}
        </fieldset>
        <label>Название<Input value={title} onChange={e => name(e.target.value)} placeholder="Название пака" maxLength={100}/></label>
        <fieldset className="pack-categories"><legend>Категории</legend><div className="pack-chips">{data.categories.map(tag =>
          <button key={tag} aria-pressed={tags.includes(tag)} onClick={() => setTags(tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags,tag])}>{packCategoryIcon(tag)}{tag}</button>)}</div></fieldset>
        <fieldset><legend>Ссылки</legend>{links.map((link,i) => <div key={i} className="pack-link-row">
          {(['label','url'] as const).map(field => <Input key={field} aria-label={(field === 'label' ? 'Подпись ' : 'Ссылка ') + (i+1)}
            maxLength={field === 'label' ? 60 : 2048} placeholder={field === 'label' ? 'Подпись' : 'https://'} value={link[field]}
            onChange={e => set(links.map(l => l === link ? {...l,[field]:e.target.value} : l))}/>)}
          <button aria-label="Убрать ссылку" disabled={links.length === 1} onClick={() => set(links.filter(l => l !== link))}><X size={16}/></button>
        </div>)}
        {links.length < 8 && <button className="textlink" onClick={() => set([...links,{label:'',url:''}])}>+ Добавить ссылку</button>}
        {!!used.length && !validLinks && <p role="alert">Проверь подписи и уникальные HTTPS-ссылки</p>}</fieldset>
      </div>
      <div className="pack-sample">
        <div className="sample-card" onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); attach(e.dataTransfer.files[0]) }}>
          <div className="cover-top">
            <span>Обложка</span>
            <label className="cover-pick" data-empty={!hasCover}>
              {hasCover ? <><RefreshCw size={15}/>Заменить обложку</> : <><ImagePlus size={27}/>Загрузить обложку</>}
              <input type="file" className="sr-only" accept="image/gif,image/jpeg,image/png,video/mp4,image/webp,video/webm"
                onChange={e => { attach(e.target.files?.[0]); e.target.value = '' }}/>
            </label>
          </div>
          {file ? <div className="pack-media">{file.type.startsWith('video') ? <video playsInline controls src={url} onError={() => warn('Видео не открывается')}/>
            // eslint-disable-next-line @next/next/no-img-element
            : <img alt="Обложка" src={url} onError={() => warn('Изображение не открывается')}/>}</div>
            : original?.mime && <Media path={base+'/'+original.id+'/preview'} mime={original.mime} large/>}
          <strong>{title || 'Название пака'}</strong>
          <p>{tags.join(' · ')}</p>
          <div className="pack-links">{used.filter(valid).map((l,i) => <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>)}</div>
        </div>
        {warning && <p role="alert">{warning}</p>}
        <small>JPG, PNG, GIF, MP4, WebP или WebM до 50 МБ</small>
        <small>{editing ? 'Изменения сохранятся только в библиотеке. Обновления из Telegram не заменят ручные правки.' :
          target && (!target.thread || !group?.chat) ? 'Укажи ID группы и темы в настройках' : 'Для отправки нужны группа, тема, обложка, название, категория и ссылка.'}</small>
      </div>
    </div>
    {save.error && <p role="alert">{save.error.message}</p>}
    {save.isPending && file && <Progress aria-label="Загрузка" value={progress}/>}
    <div className="pack-actions">
      {original?.draft && <Confirm title="Удалить черновик?" run={() => save.mutate('discard')}><button aria-label="Удалить черновик" disabled={save.isPending}><Trash2 size={18}/></button></Confirm>}
      <button className="secondary-button" disabled={save.isPending} onClick={close}>Отмена</button>
      {!editing && <button className="secondary-button" disabled={save.isPending || !!warning} onClick={() => save.mutate('save')}><Archive size={16}/>В буфер</button>}
      <button className="accent-button" disabled={!canSend || save.isPending} onClick={() => save.mutate(editing ? 'save' : 'send')}>
        {!editing && <Send size={16}/>}{editing ? 'Сохранить' : 'Отправить'}</button>
    </div>
  </>
}

export function GroupSettings({ data }: { data: Library }) {
  const [open, toggle] = useState(false)
  const [groups, set] = useState(data.groups)
  const refresh = useRefresh()
  const save = useMutation({
    mutationFn: () => post(base+'/groups',{groups}),
    onSuccess: async () => { await refresh(); toggle(false) },
  })
  const free = data.products.filter(p => !groups.some(g => g.product === p.id))
  return <Dialog open={open} onOpenChange={v => {if (!save.isPending) {set(data.groups);save.reset();toggle(v)}}}>
    <DialogTrigger className="secondary-button"><Settings2 size={17}/>Группы</DialogTrigger>
    <DialogContent className="pack-dialog group-settings" aria-describedby={undefined}>
      <DialogTitle>Группы и темы</DialogTitle>
      <p>Одна группа на подписку. Для отправки нужны числовые ID Telegram.</p>
      {groups.map(g => {
        const change = (patch: Partial<typeof g>) => set(groups.map(item => item === g ? {...g,...patch} : item))
        return <details key={g.product}><summary>{packProductIcon(g.product)}{g.name || 'Группа'} · {g.topics.length}</summary>
          <small>Подписка — {data.products.find(p => p.id === g.product)?.name}</small>
          <div className="pack-link-row">
            <Input aria-label="Группа" value={g.name} onChange={e => change({name:e.target.value})}/>
            <Input aria-label="ID группы" value={g.chat} placeholder="-100…" onChange={e => change({chat:e.target.value.trim()})}/>
            <button aria-label="Удалить группу" onClick={() => set(groups.filter(item => item !== g))}><Trash2 size={17}/></button>
          </div>
          {g.topics.map((t,i) => <div key={i} className="pack-link-row">
            {(['name','thread'] as const).map(field => <Input key={field} aria-label={field === 'name' ? 'Название темы' : 'ID темы'}
              value={t[field]} placeholder={field === 'name' ? 'Новая тема' : 'ID темы'}
              onChange={e => change({topics:g.topics.map(item => item === t ? {...t,[field]:e.target.value} : item)})}/>)}
            <button aria-label="Удалить тему" onClick={() => change({topics:g.topics.filter(item => item !== t)})}><X size={16}/></button>
          </div>)}
          <button className="textlink" onClick={() => change({topics:[...g.topics,{name:'',thread:''}]})}>+ Добавить тему</button>
        </details>
      })}
      {!!free.length && <Choice icon={packProductIcon} value="" label="Добавить группу" options={Object.fromEntries(free.map(p => [p.id,p.name]))}
        change={id => set([...groups,{product:id,name:free.find(p => p.id === id)!.name,chat:'',topics:[]}])}/>}
      {save.error && <p role="alert">{save.error.message}</p>}
      <button className="accent-button" disabled={save.isPending} onClick={() => save.mutate()}>Сохранить</button>
    </DialogContent>
  </Dialog>
}
