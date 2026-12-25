import type { Metadata, Viewport } from 'next'
import './globals.css'
import './menu.css'
import './motion.css'
import './interactions.css'
import { Launch } from '@/components/launch'
import { Providers } from '@/components/providers'
import { DeviceProvider } from '@/components/device-notices'
import { AppShell } from '@/components/app-shell'

export const metadata: Metadata = {
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icons/hub.svg', apple: '/icons/hub.png' },
  title: 'ХАБ',
  description: 'Управление медиаподписками ХАБ',
}
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#101010',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html suppressHydrationWarning lang="ru" data-scroll-behavior="smooth">
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try {
          const crm = location.pathname === '/admin' || location.pathname.startsWith('/admin/');
          const [color,density,motion,background='grid',tint] = (localStorage.getItem(crm ? 'hub.crm.appearance' : 'hub.appearance') || '').split(',');
          const root = document.documentElement;
          const hex = /^#[a-f0-9]{6}$/i;
          if (hex.test(color)) root.style.setProperty('--custom-accent',color);
          if (hex.test(tint)) root.style.setProperty('--custom-tint',tint);
          Object.assign(root.dataset, {color:color || (crm ? 'coral' : 'orange'),density,motion,background});
        } catch {}` }} />
        {['montserrat-cyrillic-wght', 'montserrat-latin-wght', 'days-one-cyrillic-400', 'days-one-latin-400'].map((font) => (
          <link key={font} rel="preload" href={`/fonts/${font}-normal.woff2`} as="font" type="font/woff2" crossOrigin="anonymous" />
        ))}
      </head>
      <body suppressHydrationWarning>
        <Launch />
        <Providers>
          <DeviceProvider><AppShell>{children}</AppShell></DeviceProvider>
        </Providers>
      </body>
    </html>
  )
}
