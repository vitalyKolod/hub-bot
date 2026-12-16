import type { Metadata, Viewport } from 'next'
import './globals.css'
import './menu.css'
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
    <html lang="ru">
      <head>
        {['montserrat-cyrillic-wght', 'montserrat-latin-wght', 'days-one-cyrillic-400', 'days-one-latin-400'].map((font) => (
          <link key={font} rel="preload" href={`/fonts/${font}-normal.woff2`} as="font" type="font/woff2" crossOrigin="anonymous" />
        ))}
      </head>
      <body suppressHydrationWarning>
        <Providers>
          <DeviceProvider><AppShell>{children}</AppShell></DeviceProvider>
        </Providers>
      </body>
    </html>
  )
}
