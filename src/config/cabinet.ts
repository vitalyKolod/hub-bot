export function cabinetUrl(path?: string) {
  const base = [process.env.MINI_APP_URL, process.env.HUB_WEB_ORIGIN]
    .find(url => url?.startsWith('https://') && URL.canParse(url))
    || 'https://hab-cabinet.vercel.app'
  return path ? new URL(path, base).href : base
}
