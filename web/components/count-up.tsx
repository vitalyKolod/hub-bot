'use client'
import { useLayoutEffect, useRef } from 'react'
import { animate, useReducedMotion } from 'motion/react'

const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
export function CountUp({ to, scale = 1 }: { to: number; scale?: number }) {
  const node = useRef<HTMLSpanElement>(null)
  const last = useRef(0)
  const reduce = useReducedMotion()
  const label = format.format(to / scale)
  useLayoutEffect(() => {
    const el = node.current
    if (!el) return
    const draw = (value: number) => {
      last.current = value
      el.textContent = format.format(Math.round(value) / scale)
    }
    if (reduce || last.current === to) return draw(to)
    draw(last.current)
    const animation = animate(last.current, to, { duration: .64, ease: [0.2, 0.75, 0.25, 1], onUpdate: draw })
    return () => animation.stop()
  }, [to, scale, reduce])
  return <span className="count-up" aria-label={label} ref={node}>{label}</span>
}
