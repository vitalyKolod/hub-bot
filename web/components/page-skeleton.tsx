'use client'

import { usePathname } from 'next/navigation'

export function SkeletonRows({ count = 3, news = false }: { count?: number; news?: boolean }) {
  return <div className={news ? 'sk-rows sk-news' : 'sk-rows'} aria-hidden="true">
    {Array.from({ length: count }, (_, i) => <div key={i}>
      <i /><span><i /><i />{news && <i />}</span>{news && <i />}
    </div>)}
  </div>
}

function Panel({ children }: { children?: React.ReactNode }) {
  return <div className="card panel sk-panel"><i />{children ?? <SkeletonRows />}</div>
}

function Layout({ path }: { path: string }) {
  const [, section, detail] = path.replace(/^\/admin(?=\/|$)/, '').split('/')
  if (path === '/') return <div className="dashboard">
    <div className="card sk-hero"><i /><i /><i /><i /></div>
    <Panel><div className="sk-action"><i /><i /></div></Panel>
    <Panel />
    <Panel><SkeletonRows count={1} news /></Panel>
  </div>
  switch (section) {
    case 'catalog':
    case 'library':
    case 'learning':
    case 'lessons':
      return <div className="stack">
        {section === 'library' && <i className="sk-tabs" />}
        <div className="sk-filters"><i /><i /></div>
        <div className="catalog showcase">
          {Array.from({ length: 6 }, (_, i) => section === 'catalog'
            ? <div className="card panel" key={i}><SkeletonRows count={1} /><i className="sk-button" /></div>
            : <div className="card sk-media" key={i} />)}
        </div>
      </div>
    case 'news':
      return <div className="card sk-feed"><SkeletonRows news count={5} /></div>
    case 'support':
      if (detail) return <div className="card panel sk-chat"><i /><i /><i /><i /></div>
      return <div className="stack"><div className="card panel"><SkeletonRows count={1} /></div>
        <div className="grid2"><Panel><div className="sk-form"><i /><i /><i /></div></Panel><Panel /></div>
      </div>
    case 'teams':
      if (!detail && path === '/teams') return <div className="stack">
        <div className="grid2"><Panel><i className="sk-button" /></Panel><Panel><i className="sk-button" /></Panel></div>
        <Panel />
      </div>
      break
    case 'subscriptions':
      return <div className="dashboard"><Panel /><Panel><SkeletonRows count={2} /></Panel></div>
    case 'profile':
      return <div className="profile-grid"><Panel><i className="sk-avatar" /></Panel>
        <Panel><div className="sk-form"><i /><i /><i /><i /></div></Panel>
      </div>
    case 'guide':
      return <div className="grid2"><Panel /><Panel /></div>
  }
  return <div className="stack"><div className="sk-filters"><i /><i /></div>
    <div className="card panel"><SkeletonRows count={6} /></div>
  </div>
}

export function PageSkeleton({ rows = false, persistent = false }: { rows?: boolean; persistent?: boolean } = {}) {
  const path = usePathname()
  // Profile, route and feed share the same loader across Suspense boundaries.
  if (path === '/library' && !rows && !persistent) return <span role="status" data-library-pending>Загружаем библиотеку…</span>
  return <div className={persistent ? "hub-loading library-loading" : "hub-loading"} role="status" aria-label="Загружаем ХАБ">
    {rows ? <SkeletonRows /> : <div className="page" aria-hidden="true">
      <div className="heading"><i className="sk-title" /></div>
      <Layout path={path} />
    </div>}
  </div>
}
