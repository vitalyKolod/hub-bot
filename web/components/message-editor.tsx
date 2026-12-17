'use client'
import { useEffect, useRef, useState, type MouseEvent, type DragEvent } from 'react'
import { Bold, Italic, Underline, Strikethrough, Code, Quote, List, Link2, Copy, Scissors, ClipboardPaste, Trash2, ImagePlus } from 'lucide-react'
import { linkAllowed, type MessageNode } from '@/lib/announcement'
import { restoreMessage, afterPhoto, dropPosition, keepBreak, photoElement, readPhoto, selectRange, serialize } from './message-document'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { useToast } from './toast'

const tools = [
  ['bold','Жирный',Bold],['italic','Курсив',Italic],['underline','Подчёркнутый',Underline],
  ['strikeThrough','Зачёркнутый',Strikethrough],['code','Код',Code],['quote','Цитата',Quote],
  ['insertUnorderedList','Список',List],
] as const
const commands = [
  ['copy','Копировать',Copy,'C'],['cut','Вырезать',Scissors,'X'],['paste','Вставить',ClipboardPaste,'V'],
  ['link','Добавить ссылку',Link2,'K'],['delete','Удалить',Trash2,'Del'],
] as const

export function MessageEditor({ initial, change, busy, loading }: {
  initial: MessageNode[]
  change: (nodes: MessageNode[]) => void; busy: boolean; loading: (value: boolean) => void
}) {
  const body = useRef<HTMLDivElement>(null)
  const original = useRef(initial)
  useEffect(() => { body.current?.replaceChildren(...original.current.map(restoreMessage)) }, [])
  const file = useRef<HTMLInputElement>(null)
  const saved = useRef<Range | null>(null)
  const replacing = useRef<HTMLElement | null>(null)
  const drag = useRef<HTMLElement | null>(null)
  const guide = useRef<HTMLSpanElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  type InputSelection = { input:HTMLInputElement; start:number; end:number }
  const [menu, setMenu] = useState<{ left:number; top:number; field?:InputSelection }>()
  const [link, setLink] = useState<string>()
  const [photo, setPhoto] = useState<HTMLElement>()
  const [active, setActive] = useState<string[]>([])
  const toast = useToast()
  const sync = () => change(serialize(body.current!))
  function remember() {
    const s = getSelection()
    if (s?.rangeCount && body.current?.contains(s.anchorNode) && body.current.contains(s.focusNode))
      saved.current = s.getRangeAt(0).cloneRange()
  }
  useEffect(() => {
    function track() {
      if (document.activeElement !== body.current) return
      setActive(tools.filter(([cmd]) => cmd==='quote' ? document.queryCommandValue('formatBlock')==='blockquote' :
        document.queryCommandState(cmd)).map(([cmd])=>cmd))
    }
    document.addEventListener('selectionchange',track)
    return () => document.removeEventListener('selectionchange',track)
  },[])
  useEffect(() => {
    if (!menu) return
    const hide = () => setMenu(undefined)
    const outside = (e:Event) => { if (!(e.target instanceof Element && e.target.closest('.letter-context'))) hide() }
    document.addEventListener('pointerdown',outside,true)
    const keydown=(e:KeyboardEvent)=>{if(e.key==='Escape')e.preventDefault();hide()}
    document.addEventListener('keydown',keydown,true)
    window.addEventListener('blur',hide)
    window.addEventListener('resize',hide)
    window.addEventListener('scroll',outside,true)
    return () => {
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('keydown',keydown,true)
      window.removeEventListener('blur',hide)
      window.removeEventListener('resize',hide)
      window.removeEventListener('scroll',outside,true)
    }
  },[menu])
  useEffect(() => {
    const editor=body.current!
    const dialog=editor.closest<HTMLElement>('[role=dialog]')!
    function openMenu(e: Event) {
      if (!(e instanceof window.MouseEvent) || e.shiftKey || window.matchMedia('(pointer:coarse)').matches) return
      const input=e.target instanceof HTMLInputElement ? e.target : null
      const box=dialog.getBoundingClientRect()
      let rect: DOMRect
      let field: InputSelection | undefined
      if (input) {
        const {selectionStart:start,selectionEnd:end}=input
        if(start===null || end===null || start===end)return
        field={input,start,end}
        rect=input.getBoundingClientRect()
      } else {
        const s=getSelection()
        if (!(e.target instanceof Node) || !editor.contains(e.target) || !s?.rangeCount || !s.toString() ||
          !editor.contains(s.anchorNode) || !editor.contains(s.focusNode)) return
        saved.current=s.getRangeAt(0).cloneRange()
        rect=saved.current.getBoundingClientRect()
      }
      e.preventDefault()
      const height=field?175:254
      const x=field&&e.clientX?e.clientX:rect.left+rect.width/2
      const y=rect.bottom+8+height<=box.bottom?rect.bottom+8:rect.top-height-8
      setMenu({ field,left:Math.max(6,Math.min(box.width-272,x-box.left-132)),
        top:Math.max(5,Math.min(box.height-height-5,y-box.top)) })
    }
    dialog.addEventListener('contextmenu',openMenu)
    return ()=>dialog.removeEventListener('contextmenu',openMenu)
  },[])
  function restore() {
    if (saved.current && body.current?.contains(saved.current.commonAncestorContainer))
      selectRange(body.current,saved.current)
    else body.current?.focus()
  }
  async function run(cmd:string, url?:string) {
    const field=menu?.field
    if(field) {
      field.input.focus()
      field.input.setSelectionRange(field.start,field.end)
    } else {
      if (!menu && !url && document.activeElement===body.current) remember()
      restore()
    }
    setMenu(undefined)
    const selected = getSelection()?.toString()
    if (cmd==='link' && !url) {
      if (!selected) return toast('Сначала выдели текст ссылки')
      remember()
      setLink('')
      return
    }
    if (cmd==='quote') document.execCommand('formatBlock',false,document.queryCommandValue('formatBlock')==='blockquote'?'div':'blockquote')
    else if (cmd==='code') {
      if (!selected) return toast('Выдели фрагмент кода')
      const code=document.createElement('code')
      code.textContent=selected
      document.execCommand('insertHTML',false,code.outerHTML)
    } else if (cmd==='paste') {
      try {
        const text=await navigator.clipboard.readText()
        if (document.activeElement!==(field?.input ?? body.current)) return
        if (!text || !document.execCommand('insertText',false,text)) throw Error()
      } catch { toast('Для вставки нажми Ctrl + V или ⌘V') }
    } else if (!document.execCommand(cmd==='link'?'createLink':cmd,false,url)) {
      toast('Используй сочетание клавиш для этой команды')
    }
    if (!field) { remember(); sync() }
  }
  function choose(replace?:HTMLElement) {
    replacing.current=replace || null
    if (!replace) remember()
    file.current!.multiple=!replace
    file.current!.click()
  }
  function insert(nodes: HTMLElement[], position:Range|null) {
    const editor=body.current!
    const r=position?.cloneRange() || document.createRange()
    if (!editor.contains(r.startContainer)) r.selectNodeContents(editor)
    r.collapse(false)
    const fragment=document.createDocumentFragment()
    for (const node of nodes) {
      if (editor.contains(node)) keepBreak(node)
      fragment.append(node)
    }
    r.insertNode(fragment)
    const last=nodes[nodes.length-1]
    afterPhoto(last)
    last.scrollIntoView({block:'nearest'})
    remember()
    sync()
  }
  async function upload(files: FileList, position: Range|null, replace?:HTMLElement|null) {
    if (!files.length || busy) return
    const items=Array.from(files)
    if (!replace && body.current!.querySelectorAll('.letter-photo').length+items.length>12)
      return toast('До 12 изображений в публикации')
    loading(true)
    try {
      const nodes: HTMLElement[]=[]
      for (const f of items) nodes.push(photoElement(await readPhoto(f)))
      if (!body.current) return
      if (replace && body.current.contains(replace)) {
        replace.querySelector('img')!.replaceWith(nodes[0].querySelector('img')!)
        sync()
      } else insert(nodes,position)
    } catch { toast('Не удалось добавить фото. Выбери PNG, JPG, WebP или GIF до 15 МБ.') }
    finally { loading(false) }
  }
  function endDrag() {
    guide.current!.hidden=true
    drag.current=null
  }
  function drop(e:DragEvent) {
    e.preventDefault()
    const r=dropPosition(body.current!, e.clientX,e.clientY,guide.current!)
    const moving=drag.current
    endDrag()
    if (!moving) return void upload(e.dataTransfer.files,r)
    if (moving.contains(r.startContainer) || (r.startContainer===moving.parentNode &&
      [moving,moving.nextSibling].includes(r.startContainer.childNodes[r.startOffset] || null))) return
    insert([moving],r)
  }
  const formatButtons=tools.map(([cmd,label,Icon])=><button key={cmd} title={label} aria-label={label}
    aria-pressed={active.includes(cmd)} onClick={()=>run(cmd)}><Icon size={17}/></button>)
  const preserve=(e:MouseEvent)=>e.preventDefault()
  return <div className="letter-rich">
    <div className="letter-tools" onMouseDown={preserve}>
      {formatButtons}
      <button title="Добавить ссылку" aria-label="Добавить ссылку" onClick={()=>run('link')}><Link2 size={17}/></button>
      <button className="letter-add" disabled={busy} onClick={()=>choose()}><ImagePlus size={17}/> Фото</button>
    </div>
    <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,image/gif"
      onChange={e=>{if(e.target.files) void upload(e.target.files,saved.current,replacing.current);e.target.value=''}}/>
    <div className="letter-body" contentEditable role="textbox" aria-multiline aria-label="Текст сообщения" ref={body}
      onInput={sync} onBlur={remember}
      onKeyDown={e=>{
        if(e.target instanceof HTMLInputElement)return
        if((e.metaKey||e.ctrlKey)&&e.code==='KeyK'){e.preventDefault();remember();void run('link')}
      }}
      onPaste={e=>{
        if(e.target instanceof HTMLInputElement)return
        e.preventDefault()
        if(e.clipboardData.files.length){remember();void upload(e.clipboardData.files,saved.current)}
        else document.execCommand('insertText',false,e.clipboardData.getData('text/plain'))
      }}
      onClick={e=>{
        if(e.target instanceof HTMLImageElement) setPhoto(e.target.closest<HTMLElement>('.letter-photo') || undefined)
      }}
      onDragStart={e=>{
        if(!(e.target instanceof HTMLImageElement))return
        drag.current=e.target.closest('.letter-photo')
        e.dataTransfer.effectAllowed='move'
        e.dataTransfer.setDragImage(thumb.current!,-10,-12)
      }}
      onDragEnd={endDrag}
      onDragOver={e=>{
        e.preventDefault()
        if(!drag.current&&!e.dataTransfer.types.includes('Files'))return
        e.dataTransfer.dropEffect=drag.current?'move':'copy'
        dropPosition(body.current!,e.clientX,e.clientY,guide.current!)
      }}
      onDragLeave={e=>{if(!(e.relatedTarget instanceof Node && body.current?.contains(e.relatedTarget)))guide.current!.hidden=true}}
      onDrop={drop}/>
    <span ref={guide} hidden className="letter-guide"/>
    <span ref={thumb} className="letter-thumb"><ImagePlus size={20}/></span>
    {menu&&<div className="letter-context" style={{left:menu.left,top:menu.top}} onMouseDown={preserve}>
      {!menu.field&&<div className="letter-tools">{formatButtons}</div>}
      {commands.filter(([cmd])=>!menu.field || cmd!=='link').map(([cmd,label,Icon,key])=><button key={cmd} onClick={()=>run(cmd)}>
        <Icon size={17}/>{label}<kbd>{key==='Del'?key:(/Mac/.test(navigator.platform)?'⌘':'Ctrl + ')+key}</kbd>
      </button>)}
    </div>}
    <Dialog open={link!==undefined} onOpenChange={v=>{if(!v)setLink(undefined)}}>
      <DialogContent className="letter-mini" aria-describedby={undefined} onCloseAutoFocus={e=>e.preventDefault()}>
        <DialogTitle>Ссылка в тексте</DialogTitle>
        <input aria-label="Адрес ссылки" placeholder="https://…" value={link??''} onChange={e=>setLink(e.target.value)}/>
        <button className="accent-button" disabled={!linkAllowed(link?.trim()||'')} onClick={()=>{
          setLink(undefined);void run('link',link!.trim())
        }}>Применить</button>
      </DialogContent>
    </Dialog>
    <Dialog open={!!photo} onOpenChange={v=>{if(!v)setPhoto(undefined)}}>
      <DialogContent className="letter-mini" aria-describedby={undefined} onCloseAutoFocus={e=>e.preventDefault()}>
        <DialogTitle>Изображение в тексте</DialogTitle>
        <button className="accent-button" onClick={()=>{setPhoto(undefined);afterPhoto(photo!);sync()}}>Писать под фото</button>
        <button className="secondary-button" onClick={()=>{choose(photo);setPhoto(undefined)}}>Заменить</button>
        <button onClick={()=>{keepBreak(photo!);photo!.remove();setPhoto(undefined);sync()}}>Удалить фото</button>
      </DialogContent>
    </Dialog>
  </div>
}
