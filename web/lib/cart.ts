'use client'
import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query'
import { useToast } from '@/components/toast'
import { post } from './data'
import type { Team } from './types'

type Change = { product: string; remove?: string }
const key = (teamId?: string) => ['cart-change', teamId]

export function useCartChange(teamId?: string) {
  const client = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationKey: key(teamId),
    mutationFn: ({ product, remove }: Change) =>
      post('/api/teams/' + teamId + '/cart', remove ? { remove } : { product }),
    onSuccess: (_, change) => {
      toast(change.remove ? 'Убрано из корзины' : 'Добавлено в корзину', 'cart')
      return client.invalidateQueries({ queryKey: ['/api/teams'], exact: true })
    },
    onError: (error) => toast(error.message),
  })
}

// Keep the server snapshot intact. Failed changes drop out of the preview automatically.
export function useCartPreview(team?: Team) {
  const pending = useMutationState({
    filters: { mutationKey: key(team?.id), status: 'pending', exact: true },
    select: (mutation) => mutation.state.variables as Change,
  })
  if (!team || team.viewerRole !== 'owner' || !pending.length) return { team, busy: [] }
  const cart = new Map(team.cart.map((item) => [item.product, item]))
  for (const { product, remove } of pending) {
    if (remove) cart.delete(product)
    else if (!cart.has(product)) cart.set(product, { product, id: 'pending-' + product })
  }
  return { team: { ...team, cart: [...cart.values()] }, busy: pending.map((item) => item.product) }
}
