'use client'
import { useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query'
import { ThumbsDown, ThumbsUp } from 'lucide-react'
import { api } from '@/lib/api'
import { post, useHub } from '@/lib/data'
import { useToast } from './toast'

type Poll = { yes: number; no: number; vote: boolean | null }

function withVote(poll: Poll, vote: boolean): Poll {
  if (poll.vote === vote) return poll
  return {
    yes: poll.yes + Number(vote) - Number(poll.vote === true),
    no: poll.no + Number(!vote) - Number(poll.vote === false),
    vote,
  }
}

export function FeaturePoll({ feature }: { feature: 'library' | 'learning' | 'forum' }) {
  const { me } = useHub()
  const toast = useToast()
  const client = useQueryClient()
  const path = '/api/feature-votes/' + feature
  const key = [path, me.telegramId]
  const poll = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => api<Poll>(path, { signal }),
    refetchInterval: 60000,
  })

  // Serialize writes per person and section, but always show the last tap.
  const pending = useMutationState({
    filters: { mutationKey: key, status: 'pending' },
    select: mutation => mutation.state.variables as boolean,
  })
  const save = useMutation({
    mutationKey: key,
    scope: { id: key.join(':') },
    mutationFn: (vote: boolean) => post('/api/me/vote', { feature, vote }),
    onSuccess: async (_, vote) => {
      await client.cancelQueries({ queryKey: key })
      client.setQueryData<Poll>(key, old => old && withVote(old, vote))
    },
    onSettled: (_, error) => {
      if (client.isMutating({ mutationKey: key }) !== 1) return
      if (error) toast('Не удалось сохранить голос. Попробуй ещё раз.')
      void client.invalidateQueries({ queryKey: key })
    },
  })
  const last = pending.at(-1)
  const result = poll.data && last !== undefined ? withVote(poll.data, last) : poll.data
  const selected = result ? result.vote : last ?? me.featureVotes?.[feature]

  return <div className="section-poll" role="group" aria-labelledby="poll-title">
    <strong id="poll-title">Тебе интересен этот раздел?</strong>
    {[true, false].map(vote => {
      const Icon = vote ? ThumbsUp : ThumbsDown
      return <button key={String(vote)} type="button" aria-pressed={selected === vote}
        onClick={() => { if (selected !== vote) save.mutate(vote) }}>
        <Icon size={18} aria-hidden="true" />
        {vote ? 'Да' : 'Нет'}
        <span aria-live="polite">{result ? (vote ? result.yes : result.no) : '—'}</span>
      </button>
    })}
  </div>
}
