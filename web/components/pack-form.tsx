import { libraryThemes, mergeThemes, themeKey, validTheme } from '@/lib/library-themes'
import { allowedFormats, formatGroups, formatName } from '@/lib/request-formats'
import { PackFormats, RequestSummary } from './request-controls'
import type { RequestItem } from './library-requests'
import { MatchNotice, usePackMatches } from './pack-matches'
import { useEffect, useRef, useState } from 'react'
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { Eye, EyeOff, Check, Archive, ImagePlus, RefreshCw, Pencil, Plus, Send, Settings2, Trash2, X } from 'lucide-react'
import { api, HubError } from '@/lib/api'
import { post } from '@/lib/data'
import { packProductIcon, packCategoryIcon, packThemeIcon } from './pack-icons'
import { Choice, Confirm } from './controls'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { Input } from './ui/input'
import { parseRequestLinks } from '@/lib/request-links'
import { orderedLinks } from '@/lib/pack-links'
import { useToast } from './toast'
import { Media, type Library, type Pack, type PackLink } from './content-library'

const firstCategories = ['Motion Backgrounds', 'Motion Titles', 'Still Backgrounds', 'Still Titles',
  'Pro Layers', 'Pro Titles', 'Countdown Timers']

function categoryOrder(tags: string[]) {
  return [...firstCategories.filter(tag => tags.includes(tag)), ...tags.filter(tag => !firstCategories.includes(tag))]
}

const base = '/api/admin/library'
type RecordId = { id: string; version: string }
type Props = { request?: RequestItem; source?: { product: string; url: string; topic: string }; previewUrl?: string; data: Library; pack?: Pack; done?: (draft: boolean) => void }
function valid(link: PackLink) {
  if (!link.label.trim() || !URL.canParse(link.url)) return false
  const url = new URL(link.url)
  return url.protocol === 'https:' && !url.username && !url.password
}
function issues(group: boolean, title: string, cover: boolean, tags: string[], links: PackLink[], warning = '') {
  const used = links.filter(l => l.url.trim() || (l.label.trim() && !['Источник','Скачать'].includes(l.label)))
  const bad = used.find(l => !valid(l))
  const linkError = !used.length ? 'хотя бы одна ссылка' : used.length > 8 ? 'максимум 8 ссылок'
    : bad ? !bad.label.trim() ? 'подпись ссылки' : 'HTTPS-ссылка «' + bad.label + '»'
    : new Set(used.map(l => l.url.trim())).size !== used.length ? 'повтор ссылки' : ''
  return { group: !group && 'группа', title: !title.trim() && 'название', cover: warning || (!cover && 'обложка'),
    tags: !tags.length && 'категория', links: linkError }
}

function draftIssues(pack: Pack, data: Library) {
  return issues(data.groups.some(g => g.product === pack.product), pack.title, !!pack.mime, pack.categories, pack.links)
}

function Readiness({ errors, editing }: { errors: ReturnType<typeof issues>; editing?: boolean }) {
  const missing = Object.values(errors).filter(Boolean)
  return <div role="status" className="pack-readiness" data-ready={!missing.length}>
    {missing.length ? 'Проверь: ' + missing.join(' · ') : editing ? 'Можно сохранить' : 'Готов к отправке'}
  </div>
}

async function savePack(path: string, fields: object, update?: (stage: string) => void) {
  const saveId = crypto.randomUUID()
  let result = await post<RecordId | { pending: true }>(path, { ...fields, saveId })
  let failures = 0
  let delay = 200
  while ('pending' in result) {
    await new Promise(resolve => setTimeout(resolve, delay))
    delay = Math.min(1000, delay * 2)
    try {
      result = await api<RecordId | { pending: true }>(base + '/saves/' + saveId)
      failures = 0
    } catch (error) {
      if (error instanceof HubError && error.status !== 0) throw error
      if (++failures >= 3) throw new Error('Не удалось проверить результат. Проверь список паков перед повтором.')
      update?.('Проверка статуса…')
    }
  }
  return result
}

async function uploadParts(file: File, upload: string, signal?: AbortSignal) {
  const size = 3 * 1024 * 1024
  let next = 0
  async function send() {
    while (next < file.size && !signal?.aborted) {
      const offset = next
      next += size
      await api(base + '/uploads/' + upload + '/' + offset / size, {
        method: 'POST', headers: { 'content-type': 'application/octet-stream' },
        body: file.slice(offset, offset + size), signal,
      })
    }
  }
  await Promise.all([send(), send()])
}

function prepareCover(file: File) {
  const id = crypto.randomUUID()
  const controller = new AbortController()
  const path = base + '/uploads/' + id
  const prepared = uploadParts(file, id, controller.signal).then(async () => {
    if (controller.signal.aborted) return false
    await post(path + '/prepare', { size: file.size })
    return true
  }).catch(() => { controller.abort(); return false })
  return {
    id, prepared,
    cancel() {
      controller.abort()
      void prepared.then(ok => { if (ok) return post(path + '/cancel') }).catch(() => {})
    },
  }
}

function publishDraft(pack: Pack, data: Library) {
  const group = data.groups.find(g => g.product === pack.product)
  const topic = group?.topics.some(t => t.name === pack.topic) ? pack.topic : ''
  return savePack(base + '/' + pack.id + '/edit', {
    title: pack.title, product: pack.product, categories: pack.categories, themes: pack.themes, links: pack.links,
    topic, version: pack.version, webOnly: true,
  })
}

const publishKey = ['library-publish']
function useRefresh() {
  const client = useQueryClient()
  return () => Promise.all([base,'/api/library','/api/admin/library/requests','/api/library/requests','/api/admin/inbox'].map(path => client.invalidateQueries({ queryKey: [path] })))
}

export function BufferTools({ data }: { data: Library }) {
  const refresh = useRefresh()
  const [sent, update] = useState(0)
  const publishing = useIsMutating({ mutationKey: publishKey }) > 0
  const list = data.packs.filter(p => p.draft && !Object.values(draftIssues(p, data)).some(Boolean))
  const toast = useToast()
  const send = useMutation({
    mutationKey: publishKey,
    mutationFn: async () => {
      update(0)
      for (const [i, pack] of list.entries()) {
        await publishDraft(pack, data)
        update(i + 1)
      }
    },
    onSuccess: () => toast('Паки опубликованы'),
    onError: error => toast(error.message),
    onSettled: async () => { await refresh() },
  })
  return <div className="buffer-tools">
    <span>{send.isPending ? 'Отправлено ' + sent + ' из ' + list.length : 'Готовы к отправке · ' + list.length}</span>
    <Confirm title="Отправить готовые паки?" description="Готовые паки появятся в библиотеке HUB. Незаполненные останутся в буфере."
      run={() => send.mutate()}>
      <button className="accent-button" disabled={!list.length || publishing}><Send size={16}/>Отправить все</button>
    </Confirm>
  </div>
}

export function PackForm(props: Props) {
  const [open, toggle] = useState(false)
  const [busy, lock] = useState(false)
  const pack = props.pack
  const errors = pack?.draft && draftIssues(pack, props.data)
  const toast = useToast()
  const refresh = useRefresh()
  const publishing = useIsMutating({ mutationKey: publishKey }) > 0
  const send = useMutation({
    mutationKey: publishKey,
    mutationFn: (draft: Pack) => publishDraft(draft, props.data),
    onSuccess: () => toast('Опубликовано в HUB'),
    onError: error => toast(error.message),
    onSettled: async () => { await refresh() },
  })
  return <Dialog open={open} onOpenChange={v => { if (!busy) toggle(v) }}>
    <DialogTrigger disabled={!!pack?.draft && publishing}
      className={pack && !props.source ? 'pack-mark pack-edit' : 'accent-button'} data-draft={pack?.draft}
      aria-label={pack && props.source ? 'Дополнить пак' : pack ? 'Изменить «' + (pack.title || 'Черновик') + '»' : props.source ? 'Создать пак' : 'Добавить пак'}>
      {pack ? <><Pencil size={17}/>{props.source && 'Дополнить пак'}</> : <><Plus size={17}/>{props.source ? 'Создать пак' : 'Добавить пак'}</>}
    </DialogTrigger>
    {pack?.draft && errors && <><Readiness errors={errors}/>
    <button className="accent-button draft-status" disabled={publishing || Object.values(errors).some(Boolean)}
      onClick={() => send.mutate(pack)}>
      {send.isPending ? 'Отправляется…' : 'Отправить'}</button></>}
    <DialogContent className="pack-dialog pack-editor" aria-describedby={undefined} showCloseButton={!busy}>
      <Editor {...props} lock={lock} close={() => toggle(false)}/>
    </DialogContent>
  </Dialog>
}

function ThemePicker({ options, value, change }: {
  options: string[]; value: string[]; change: (names: string[]) => void
}) {
  const [draft, setDraft] = useState<string>()
  const choices = mergeThemes([...options, ...value])
  const duplicate = draft && choices.find(name => themeKey(name) === themeKey(draft))
  function add() {
    if (!validTheme(draft) || duplicate) return
    change(mergeThemes([...value, draft], choices))
    setDraft(undefined)
  }
  return <fieldset className="pack-categories pack-themes">
    <legend>Тематика</legend>
    <div className="pack-chips">
      {choices.map(name => <button type="button" key={name} aria-pressed={value.includes(name)}
        onClick={() => change(value.includes(name) ? value.filter(t => t !== name) : [...value, name])}>
        {packThemeIcon(name)}{name}
      </button>)}
      {draft === undefined ? (
        <button type="button" className="theme-add" aria-label="Добавить новую тему" onClick={() => setDraft('')}>
          <Plus/>Новая
        </button>
      ) : (
        <div className="pack-theme-create">
          <input autoFocus aria-label="Название тематики" aria-invalid={!!duplicate} placeholder="Новая тема" maxLength={40}
            value={draft} onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') { event.preventDefault(); add() }
              if (event.key === 'Escape') { event.preventDefault(); setDraft(undefined) }
            }}/>
          <button type="button" aria-label="Добавить тему" disabled={!validTheme(draft) || !!duplicate} onClick={add}><Check/></button>
          <button type="button" aria-label="Отменить создание тематики" onClick={() => setDraft(undefined)}><X/></button>
        </div>
      )}
    </div>
    {duplicate && <p role="alert">Тематика «{duplicate}» уже есть. {value.includes(duplicate) ? 'Она уже выбрана.' : 'Выбери её в списке выше.'}</p>}
  </fieldset>
}

function LinkPicker({ product, links, quality, add }: {
  product: string
  links: PackLink[]
  quality: { formats: string[]; unavailable: string[] }
  add: (label: string) => void
}) {
  const [open, toggle] = useState(false)
  const choosing = useRef(false)
  const added = new Set(links.map(link => link.label.trim().toLowerCase()))
  function choose(label: string) {
    choosing.current = true
    toggle(false)
    add(label)
  }
  return <Popover open={open} onOpenChange={toggle}>
    <PopoverTrigger type="button" className="textlink pack-add-link"><Plus size={16}/>Добавить ссылку</PopoverTrigger>
    <PopoverContent align="start" collisionPadding={12} className="pack-link-picker" aria-label="Формат ссылки"
      onCloseAutoFocus={event => {
        if (choosing.current) event.preventDefault()
        choosing.current = false
      }}>
      {product && formatGroups(product).map(([group, values]) => <section key={group}>
        <strong>{group || 'Качество'}</strong>
        <div>{values.map(value => {
          const label = formatName(group, value)
          const selected = added.has(label.toLowerCase())
          const unavailable = quality.unavailable.includes(label)
          const hint = selected ? 'Уже добавлено' : unavailable ? 'Нет в оригинале' : label
          return <button type="button" key={label} aria-label={label} title={hint}
            disabled={selected || unavailable} data-ready={quality.formats.includes(label)}
            onClick={() => choose(label)}>
            {selected ? <Check size={14}/> : unavailable ? <X size={14}/> : <Plus size={14}/>}{value}
          </button>
        })}</div>
      </section>)}
      <button type="button" className="custom-link" onClick={() => choose('')}><Plus size={15}/>Своя ссылка</button>
    </PopoverContent>
  </Popover>
}

function Editor({ data, pack, done, lock, close, previewUrl, source, request }: Props & { lock: (busy: boolean) => void; close: () => void }) {
  const [original] = useState(pack)
  const [quality, setQuality] = useState({formats: pack?.formats ?? [], unavailable: pack?.unavailable ?? []})
  const [title, name] = useState(pack?.title ?? '')
  const [product, choose] = useState(pack?.product ?? source?.product ?? '')
  const [themes, setThemes] = useState(pack?.themes ?? [])
  const [tags, setTags] = useState(pack?.categories ?? (source?.topic === 'Шаблоны PSD' ? ['Photoshop'] : []))
  const [links, set] = useState<PackLink[]>(() => {
    const rows = orderedLinks(pack?.links ?? (source ? [{label: 'Источник', url: source.url}] : []), true)
    if (pack?.hiddenDownloadUrl) rows[1].url = pack.hiddenDownloadUrl
    return rows
  })
  const [removedDownload, setRemovedDownload] = useState<string | null>(null)
  const [hideDownload, setHideDownload] = useState(!!pack?.hiddenDownloadUrl)
  const hasAlternative = links.slice(2).some(link => valid(link) && !/^(источник|source|скачать|download)$/i.test(link.label.trim()))
  const hidden = hideDownload && hasAlternative
  const visibleLinks = hidden ? links.filter((_, i) => i !== 1) : links
  const canAdd = links.length - links.slice(0, 2).filter(link => !link.url.trim()).length < 8
  const newLink = useRef<HTMLInputElement>(null)
  function addLink(label: string) {
    set([...links, { label, url: '' }])
    requestAnimationFrame(() => {
      newLink.current?.focus({ preventScroll: true })
      newLink.current?.scrollIntoView({ block: 'center', inline: 'nearest' })
    })
  }
  const [file, pick] = useState<File>()
  const staging = useRef<ReturnType<typeof prepareCover> | null>(null)
  useEffect(() => () => staging.current?.cancel(), [])
  const [url, show] = useState('')
  const [warning, warn] = useState('')
  const [stage, update] = useState('')
  const group = data.groups.find(g => g.product === product)
  const previousTopic = original?.product === product ? original.topic : ''
  const inferred = tags.includes('Photoshop') ? 'Шаблоны PSD' : 'Футажи'
  const target = group?.topics.find(t => t.name === previousTopic) ??
    (group?.topics.length === 1 ? group.topics[0] : group?.topics.find(t => t.name === inferred))
  const topic = target?.name ?? ''
  const hasCover = !!(file || original?.mime)
  const editing = original && !original.draft
  const used = visibleLinks.filter(l => l.url.trim())
  const errors = issues(!!group, title, hasCover, tags, visibleLinks, warning)
  if (!errors.links && (request || quality.formats.length || original?.links.some(l => /^(скачать|download)$/i.test(l.label.trim()))) && !used.some(l => !/^(источник|source)$/i.test(l.label.trim())))
    errors.links = 'ссылка для скачивания'
  if (source && !used.some(l => /^(источник|source)$/i.test(l.label.trim()) && parseRequestLinks(l.url).links[0]?.replace(/\/$/,'') === source.url.replace(/\/$/,'')))
    errors.links = 'исходная ссылка запроса'
  const check = usePackMatches(used.filter(l => /^(источник|source)$/i.test(l.label.trim()) && valid(l)).map(l => l.url.trim()), title, original?.id)
  const canPublish = !Object.values(errors).some(Boolean) && !check.matches.length && !check.checking
  const refresh = useRefresh()
  const toast = useToast()
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  function attach(f?: File) {
    if (!f) return
    if (!['image/gif','image/jpeg','image/png','video/mp4','image/webp','video/webm'].includes(f.type) ||
        !f.size || f.size > 50 * 1024 * 1024) return warn('Выбери GIF, JPG, PNG, MP4, WebP или WebM до 50 МБ')
    warn('')
    staging.current?.cancel()
    staging.current = prepareCover(f)
    pick(f)
    show(URL.createObjectURL(f))
    if (!title) name(f.name.replace(/\.[^.]+$/, '').slice(0,100))
  }
  const save = useMutation({
    mutationFn: async (action: 'save'|'discard'|'web') => {
      lock(true)
      update(action === 'discard' ? 'Удаление…' : file ? 'Загрузка в HUB…' : 'Сохранение…')
      if (action === 'discard' && original) return post(base + '/' + original.id + '/discard', { version: original.version })
      const path = original ? base + '/' + original.id + '/edit' : base
      const fields = {
        ...quality, title, product, topic, categories: tags, themes, hiddenDownloadUrl: hidden ? links[1].url.trim() : '',
        links: action === 'save' && !editing ? visibleLinks.filter(l => l.url || (l.label && !['Источник','Скачать'].includes(l.label))) : used,
        webOnly: action === 'web', version: original?.version,
      }
      if (!file) return savePack(path, fields, update)
      const pending = staging.current
      if (pending && await pending.prepared) {
        update('Сохранение на Яндекс Диск…')
        try {
          return await savePack(path, { ...fields, file: { prepared: true, upload: pending.id } }, update)
        } catch (error) {
          pending.cancel()
          staging.current = null
          if (!(error instanceof HubError && error.status === 410)) throw error
        }
      }
      // A long editing session may outlive the temporary cover.
      const upload = crypto.randomUUID()
      update('Загрузка в HUB…')
      await uploadParts(file, upload)
      update('Сохранение на Яндекс Диск…')
      return savePack(path, { ...fields, file: { upload, size: file.size, name: file.name } }, update)
    },
    onSuccess: (_, action) => {
      const draft = action === 'save' && !editing
      toast(action === 'discard' ? 'Черновик удалён' : editing ? 'Изменения сохранены' : draft ? 'В буфере' : 'Опубликовано в HUB')
      done?.(draft)
      close()
    },
    onSettled: async () => { lock(false); await refresh() },
  })
  return <>
    <DialogTitle>{editing ? 'Изменить пак' : original ? 'Черновик' : 'Новый пак'}</DialogTitle>
    <div className="pack-fields" inert={save.isPending}>
      <div className="pack-controls">
        <fieldset><legend data-needed={!!errors.group}>Группа</legend><div className="pack-chips">{data.groups.map(g =>
          <button key={g.product} aria-pressed={product === g.product} onClick={() => {
            if (product === g.product) return
            const allowed = new Set(allowedFormats(g.product))
            const formats = quality.formats.filter(v => allowed.has(v))
            const unavailable = quality.unavailable.filter(v => allowed.has(v))
            if (formats.length !== quality.formats.length || unavailable.length !== quality.unavailable.length)
              toast('У этой группы другие форматы. Проверь качество заново.')
            choose(g.product)
            setQuality({formats, unavailable})
          }}>{packProductIcon(g.product)}{g.name}</button>)}</div></fieldset>
        <label data-needed={!!errors.title}>Название<Input aria-invalid={!!errors.title} value={title} onChange={e => name(e.target.value)} placeholder="Название пака" maxLength={100}/></label>
        <fieldset className="pack-categories"><legend data-needed={!!errors.tags}>Категории</legend><div className="pack-chips">{categoryOrder(data.categories).map(tag =>
          <button key={tag} aria-pressed={tags.includes(tag)} onClick={() => setTags(tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags,tag])}>{packCategoryIcon(tag)}{tag}</button>)}</div></fieldset>
        <ThemePicker options={data.themes ?? libraryThemes} value={themes} change={setThemes}/>
        <PackFormats request={request} product={product} value={quality} change={setQuality}/>
        <fieldset><legend data-needed={!!errors.links}>Ссылки</legend>
          <div className="pack-default-links">{links.slice(0,2).map((link,i) =>
            i === 1 && removedDownload !== null && hasAlternative
              ? <button key={link.label} type="button" className="textlink" onClick={() => {
                  set(links.map((l,n) => n === 1 ? {...l, url:removedDownload} : l))
                  setRemovedDownload(null)
                }}>+ Вернуть «Скачать»</button>
              : <div key={link.label} className="pack-link-field">
                <label>{link.label}
                  <Input type="url" maxLength={2048} placeholder="https://" value={link.url} disabled={i === 1 && hidden}
                    onChange={e => {
                      if (i === 1) setRemovedDownload(null)
                      set(links.map((l,n) => n === i ? {...l,url:e.target.value} : l))
                    }}/>
                </label>
                {i === 1 && hasAlternative && <button type="button" className="download-visibility"
                  title={hidden ? 'Показать «Скачать»' : 'Скрыть «Скачать»'} aria-pressed={hidden}
                  aria-label={hidden ? 'Показать «Скачать»' : 'Скрыть «Скачать»'}
                  onClick={() => setHideDownload(!hidden)}>
                  {hidden ? <EyeOff size={17}/> : <Eye size={17}/>}
                </button>}
                {link.url && (i === 0 ? !source : hasAlternative && !hidden) &&
                  <button type="button" aria-label={'Убрать «' + link.label + '»'} onClick={() => {
                    set(links.map((l,n) => n === i ? {...l,url:''} : l))
                    if (i === 1) setRemovedDownload(link.url)
                  }}><X size={16}/></button>}
              </div>)}</div>
          {links.slice(2).map((link,i) => <div key={i} className="pack-link-row">
          {(['label','url'] as const).map(field => <Input key={field} aria-label={(field === 'label' ? 'Подпись ' : 'Ссылка ') + (i+3)}
            maxLength={field === 'label' ? 60 : 2048} placeholder={field === 'label' ? 'Подпись' : 'https://'} value={link[field]}
            ref={i === links.length - 3 && field === (link.label ? 'url' : 'label') ? newLink : undefined} onChange={e => set(links.map(l => l === link ? {...l,[field]:e.target.value} : l))}/>)}
          <button aria-label="Убрать ссылку" onClick={() => set(links.filter(l => l !== link))}><X size={16}/></button>
        </div>)}
        {canAdd && <LinkPicker product={product} links={links} quality={quality} add={addLink}/>}
        </fieldset>
      </div>
      <div className="pack-sample">
        <div className="sample-card" onDragOver={e => e.preventDefault()}
          onDrop={e => { e.preventDefault(); attach(e.dataTransfer.files[0]) }}>
          <div className="cover-top">
            <span data-needed={!!errors.cover}>Обложка</span>
            <label className="cover-pick" data-empty={!hasCover}>
              {hasCover ? <><RefreshCw size={15}/>Заменить обложку</> : <><ImagePlus size={27}/>Загрузить обложку</>}
              <input type="file" className="sr-only" accept="image/gif,image/jpeg,image/png,video/mp4,image/webp,video/webm"
                onChange={e => { attach(e.target.files?.[0]); e.target.value = '' }}/>
            </label>
          </div>
          {file ? <Media key={url} path="" mime={file.type} ready={url} onInvalid={warn} />
            : original?.mime && <Media poster={original.poster} path={base+'/'+original.id+'/preview?v='+encodeURIComponent(original.mediaKey)} mime={original.mime} ready={previewUrl} first />}
          <strong>{title || 'Название пака'}</strong>
          <p>{tags.join(' · ')}</p>
          <div className="pack-links">{used.filter(valid).map((l,i) => <a key={i} className={l.label === 'Источник' ? 'pack-origin muted hover:underline' : undefined} data-download={l.label === 'Скачать'} href={l.url} target="_blank" rel="noopener noreferrer">{l.label}</a>)}</div>
        </div>
        {warning && <p role="alert">{warning}</p>}
        <small>JPG, PNG, GIF, MP4, WebP или WebM до 50 МБ</small>
        {request && <RequestSummary request={request}/>}

      </div>
    </div>
    {save.error && <p role="alert">{save.error instanceof TypeError || (save.error instanceof HubError && !save.error.status)
      ? 'Связь с HUB прервалась. Проверь список паков перед повтором.' : save.error.message}</p>}
    {!save.isPending && <MatchNotice check={check} data={data} admin/>}
    {!save.isPending && !check.matches.length && (check.checking
      ? <small role="status">Проверяем совпадения…</small> : <Readiness errors={errors} editing={editing}/>)}
    <div className="pack-actions">
      {save.isPending ? <button className="accent-button pack-saving" role="status" disabled>
        <RefreshCw size={16} className="animate-spin"/>{stage}
      </button> : <>
      {original?.draft && <Confirm title="Удалить черновик?" run={() => save.mutate('discard')}><button aria-label="Удалить черновик" disabled={save.isPending}><Trash2 size={18}/></button></Confirm>}
      <button className="secondary-button" disabled={save.isPending} onClick={close}>Отмена</button>
      {!editing && <button className="secondary-button" disabled={save.isPending || !!warning || used.length > 8} onClick={() => save.mutate('save')}><Archive size={16}/>В буфер</button>}
      <button className="accent-button" disabled={!canPublish || save.isPending} onClick={() => save.mutate(editing ? 'save' : 'web')}>
        {request ? 'Отправить пак' : editing ? 'Сохранить' : 'Отправить'}</button>
      </>}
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
      <p>Одна группа на подписку. Для публикации в HUB достаточно названия группы.</p>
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
