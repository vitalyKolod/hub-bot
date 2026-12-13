'use client'
import { useParams } from 'next/navigation'
import { Chat } from '@/components/support'
export default function Conversation() {
  return <Chat admin id={useParams<{ id: string }>().id} />
}
