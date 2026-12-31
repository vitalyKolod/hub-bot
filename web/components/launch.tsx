'use client'

import { useEffect } from 'react'
import { usePathname } from 'next/navigation'
import './launch.css'

export function Launch() {
  const path = usePathname()
  useEffect(() => {
    const el = document.getElementById('hub-boot-recovery')
    if (el) {
      el.dataset.started = 'true'
      el.hidden = true
    }
  }, [])
  const admin = path === '/admin' || path.startsWith('/admin/')
  // Remount only when crossing between the cabinet and CRM.
  return (
    <div key={admin ? 'admin' : 'hub'} className="hub-launch" aria-hidden="true">
      <div className="launch-brand">
        <svg viewBox="0 0 64 64" className="launch-mark">
          <rect width="63" height="63" x=".5" y=".5" rx="15" fill="#060606" stroke="#ffffff30" />
          <g fill="none" strokeWidth="6.3">
            <path pathLength="1" d="M12 12a20 20 0 0 0 40 0" />
            <path pathLength="1" d="M32 32a20 20 0 0 1 20 20" />
            <path pathLength="1" d="M17 39C14 42 12 47 12 52" />
          </g>
        </svg>
        <span>ХАБ</span>
        {admin && <div className="launch-caption">Админка</div>}
      </div>
    </div>
  )
}
