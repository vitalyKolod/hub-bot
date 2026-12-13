import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  devIndicators: false,
  turbopack: {
    root: process.cwd(),
  },

  async rewrites() {
    if (process.env.HUB_API_CA || process.env.VERCEL) return []
    const target = process.env.API_PROXY_TARGET || 'http://127.0.0.1:3001'

    return { beforeFiles: [
      {
        source: '/api/:path*',
        destination: `${target}/api/:path*`,
      },
    ] }
  },
}

export default nextConfig
