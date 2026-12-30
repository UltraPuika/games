import { Fragment, useEffect, useRef, useState } from 'react'
import type { Choice } from '../shared/protocol.ts'

const EDGE = 90

/** Touch and mouse drag-and-drop, with up/down buttons as the alternative. Only the first `top` count. */
export const RankList = ({ items, top, onChange, disabled }: { items: Choice[]; top: number; onChange: (items: Choice[]) => void; disabled: boolean }) => {
  const list = useRef<HTMLOListElement>(null)
  const pointerY = useRef(0)
  const [dragging, setDragging] = useState<string | null>(null)

  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return
    const next = [...items]
    next.splice(to, 0, ...next.splice(from, 1))
    onChange(next)
  }

  const follow = () => {
    const rows = [...list.current!.querySelectorAll('li[data-item]')]
    const target = rows.findIndex((row) => {
      const box = row.getBoundingClientRect()
      return pointerY.current >= box.top && pointerY.current <= box.bottom
    })
    if (target >= 0) move(items.findIndex((i) => i.id === dragging), target)
  }
  const latestFollow = useRef(follow)
  latestFollow.current = follow

  // The list is taller than some phones: scroll while the finger rests near an edge.
  useEffect(() => {
    if (!dragging) return
    let frame = requestAnimationFrame(function scroll() {
      const step = pointerY.current < EDGE ? -9 : pointerY.current > window.innerHeight - EDGE ? 9 : 0
      if (step) {
        window.scrollBy(0, step)
        latestFollow.current()
      }
      frame = requestAnimationFrame(scroll)
    })
    return () => cancelAnimationFrame(frame)
  }, [dragging])

  return (
    <ol ref={list} className="space-y-1.5">
      {items.map((item, i) => (
        <Fragment key={item.id}>
          {i === top && (
            <li className="border-t-4 border-dashed border-white/25 text-center text-xs text-white/50">Zem līnijas neskaitās</li>
          )}
          <li
            data-item
            className={`flex items-center gap-1.5 rounded-xl border-2 px-1.5 py-1 ${dragging === item.id ? 'border-gold bg-gold/20' : i < top ? 'border-white/15 bg-white/8' : 'border-white/5 opacity-55'}`}
          >
            <span
              className="cursor-grab touch-none px-2 py-1.5 text-2xl text-white/60 select-none"
              aria-hidden
              onPointerDown={(e) => {
                if (disabled) return
                e.currentTarget.setPointerCapture(e.pointerId)
                pointerY.current = e.clientY
                setDragging(item.id)
              }}
              onPointerMove={(e) => {
                if (!dragging) return
                pointerY.current = e.clientY
                follow()
              }}
              onPointerUp={() => setDragging(null)}
              onPointerCancel={() => setDragging(null)}
              onLostPointerCapture={() => setDragging(null)}
            >
              ☰
            </span>
            <span className="w-6 text-lg font-bold text-gold">{i < top ? `${i + 1}.` : '—'}</span>
            <span className="flex-1 leading-tight font-semibold">
              <span className="mr-2 text-white/40">{item.letter}</span>
              {item.label}
            </span>
            <button type="button" className="btn !px-3 !py-1.5 !text-base" disabled={disabled || i === 0} onClick={() => move(i, i - 1)} aria-label={`${item.label} augstāk`}>▲</button>
            <button type="button" className="btn !px-3 !py-1.5 !text-base" disabled={disabled || i === items.length - 1} onClick={() => move(i, i + 1)} aria-label={`${item.label} zemāk`}>▼</button>
          </li>
        </Fragment>
      ))}
    </ol>
  )
}
