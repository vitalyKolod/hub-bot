export default function Loading() {
  return <main className="page route-loading" aria-label="Загрузка раздела" aria-busy="true">
    <div className="skeleton h-12 w-56" />
    <div className="skeleton h-64" />
  </main>
}
