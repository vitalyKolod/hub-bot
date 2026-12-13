'use client'
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { ShoppingCart } from 'lucide-react'
import { paymentIcons, type PaymentStatus } from './payment-status'

type Tone = PaymentStatus | 'cart'
const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => {})
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState<{ message: string; tone?: Tone }>()
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const show = useCallback((message: string, tone?: Tone) => {
    window.clearTimeout(timer.current)
    setNotice({ message, tone })
    timer.current = window.setTimeout(() => setNotice(undefined), 2600)
  }, [])
  const Icon = notice?.tone === 'cart' ? ShoppingCart : notice?.tone && paymentIcons[notice.tone]
  return (
    <ToastContext.Provider value={show}>
      {children}
      {notice && (
        <div role="status" className="hub-toast" data-payment={notice.tone}>
          {Icon && <Icon size={18} />}
          {notice.message}
        </div>
      )}
    </ToastContext.Provider>
  )
}
export const useToast = () => useContext(ToastContext)
