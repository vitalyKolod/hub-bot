import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, CopyCheck } from 'lucide-react'
import { api } from '@/lib/api'
import { useHub } from '@/lib/data'
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { PackDetails, type Library } from './content-library'

type Match = { formats?: string[]; id: string; title: string; published: boolean; sameTitle: boolean; links: string[] }

export function usePackMatches(links: string[], title?: string, exclude?: string) {
  const { me } = useHub()
  const path = title === undefined ? '/api/library/matches' : '/api/admin/library/matches'
  const body = links.length || title?.trim() ? JSON.stringify({ links, title, exclude }) : ''
  const [stable, setStable] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setStable(body), 250)
    return () => clearTimeout(timer)
  }, [body])
  const enabled = !!body && stable === body
  const result = useQuery({
    queryKey: [path, me.telegramId, body],
    enabled, retry: false, gcTime: 0, refetchOnWindowFocus: false,
    queryFn: ({signal}) => api<Match[]>(path, { signal, method: 'POST', body }),
  })
  const matches = enabled ? result.data ?? [] : []
  const known = new Set(matches.flatMap(match => match.links))
  return { matches, links, remaining: links.filter(link => !known.has(link)),
    checking: !!body && (!enabled || result.isPending), failed: enabled && result.isError }
}

function MatchedCard({ match, admin, data }: { match: Match; admin: boolean; data: Library }) {
  const { me, team } = useHub()
  const path = admin ? '/api/admin/library' : '/api/library'
  const detail = useQuery({
    queryKey: [path, 'duplicate', me.telegramId, team?.id, match.id], enabled: !admin, retry: false,
    queryFn: ({signal}) => api<Library>(path + '?pack=' + match.id + '&teamId=' + (team?.id ?? ''), { signal }),
  })
  const pack = (admin ? data : detail.data)?.packs.find(item => item.id === match.id)
  const back = <DialogClose className="secondary-button"><ArrowLeft size={16}/>
    {admin ? 'Вернуться в редактор' : 'Вернуться к запросу'}</DialogClose>
  if (!pack) return <DialogContent className="pack-dialog" aria-describedby={undefined}>
    <DialogTitle>{!admin && detail.isPending ? 'Открываем пак…' : 'Пак недоступен'}</DialogTitle>{back}
  </DialogContent>
  return <PackDetails pack={pack} admin={admin} product={data.products.find(p => p.id === pack.product)?.name ?? ''}
    preview={path + '/' + pack.id + '/preview?v=' + encodeURIComponent(pack.mediaKey)} back={back}/>
}

export function MatchNotice({ check, data, admin = false }: {
  check: ReturnType<typeof usePackMatches>; data: Library; admin?: boolean
}) {
  if (check.failed) return <small role="status">Не удалось проверить совпадения. Проверим при отправке.</small>
  if (!check.matches.length) return null
  return <div className="pack-matches" aria-live="polite">
    {check.matches.map(match => <MatchRow key={match.id} match={match} data={data} admin={admin}
      positions={match.links.map(link => check.links.indexOf(link) + 1)}/>)}
  </div>
}

function MatchRow({ match, data, admin, positions }: {
  match: Match; data: Library; admin: boolean; positions: number[]
}) {
  const [open, toggle] = useState(false)
  const reason = match.sameTitle && match.links.length ? 'Совпадают название и источник'
    : match.sameTitle ? 'Совпадает название' : 'Совпадает источник'
  const detail = admin ? reason + (match.published ? '' : ' · Скрыт')
    : '№' + positions.join(', ') + ' · Уже в библиотеке'
  return <Dialog open={open} onOpenChange={toggle}>
    <DialogTrigger className="pack-match" title={match.links.join('\n')}>
      <CopyCheck size={18}/>
      <span><strong>{match.title}</strong><small>{detail}</small></span>
      <b>Открыть пак</b>
    </DialogTrigger>
    {open && <MatchedCard match={match} data={data} admin={admin}/>}
  </Dialog>
}
