'use client'
import { Heading } from './dashboard'
import { FlowButton } from './flow'

export function ManagementPage({ entry, title }: { entry: string; title: string }) {
  return (
    <main className="page">
      <Heading title={title} tools={false} />
      <FlowButton key={entry} entry={entry} label={title} inline />
    </main>
  )
}
