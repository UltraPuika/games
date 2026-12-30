/** Website only: phones need to know which TV's room they are in. */
import { useState, type ReactNode } from 'react'
import { ROOM_LENGTH, phoneRoom, setPhoneRoom } from './wire.ts'

const Room = ({ children }: { children: ReactNode }) => {
  const [code, setCode] = useState('')
  const [, setChanges] = useState(0)
  const room = phoneRoom()
  const use = (next: string) => {
    setPhoneRoom(next)
    setChanges((n) => n + 1)
  }

  if (!room) {
    return (
      <form
        className="mx-auto max-w-xs space-y-4 p-6 pt-16"
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length === ROOM_LENGTH) use(code)
        }}
      >
        <h1 className="text-center text-2xl font-black">Istabas kods</h1>
        <p className="text-center text-sm text-white/60">Noskenē QR kodu TV ekrānā vai ieraksti kodu no adreses.</p>
        <input
          className="field w-full text-center !text-3xl tracking-widest uppercase"
          autoComplete="off"
          autoCorrect="off"
          maxLength={ROOM_LENGTH}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          aria-label="Istabas kods"
        />
        <button className="btn-primary w-full" disabled={code.length !== ROOM_LENGTH}>Ieiet</button>
      </form>
    )
  }

  return (
    <>
      <div className="px-3 py-1 text-right text-xs text-white/40">
        Istaba {room} · <button className="cursor-pointer underline" onClick={() => use('')}>mainīt</button>
      </div>
      {children}
    </>
  )
}

export default Room
