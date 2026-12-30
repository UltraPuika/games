/** Website only: what the TV needs besides the show, namely the host's private link. */
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { hostAccess, tvProblem } from './tv.ts'

type Access = Awaited<ReturnType<typeof hostAccess>>

const HostLink = ({ compact }: { compact: boolean }) => {
  const [access, setAccess] = useState<Access | null>(null)
  const [qr, setQr] = useState('')
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    let before: boolean | undefined
    const check = () =>
      void hostAccess().then((next) => {
        // Hide the PIN as soon as the host's phone arrives.
        if (before === false && next.connected) setOpen(false)
        before = next.connected
        setAccess(next)
      })
    check()
    const id = setInterval(check, 1000)
    return () => clearInterval(id)
  }, [open])

  useEffect(() => {
    if (access?.url) void QRCode.toDataURL(access.url, { margin: 1, width: 360 }).then(setQr)
  }, [access?.url])

  return (
    <>
      <button
        className={`btn absolute ${compact ? 'bottom-1 left-1 !px-1 !py-0 !text-xs opacity-40' : 'bottom-4 left-4 !text-base'}`}
        aria-label="Vadītāja saite"
        onClick={() => setOpen(true)}
      >
        {compact ? '🔑' : '🔑 Vadītāja saite'}
      </button>
      {open && (
        <div className="absolute inset-0 grid place-items-center bg-black/90 p-4">
          <div className="card flex max-w-lg flex-col items-center gap-3 text-center">
            <h2 className="text-2xl font-black">Vadītāja tālrunis</h2>
            <p className="text-amber-200">Noskenē tikai vadītājs, vēl pirms šis ekrāns redzams spēlētājiem.</p>
            {access && qr ? (
              <>
                <img src={qr} alt="Vadītāja QR kods" className="size-64 rounded-2xl" />
                <p>PIN: <b className="text-2xl tracking-widest">{access.pin}</b></p>
                <a className="text-sm break-all text-electric underline" href={access.url} target="_blank" rel="noreferrer">{access.url}</a>
                {access.connected && <p className="text-emerald-300">Vadītājs ir pievienojies.</p>}
              </>
            ) : (
              <p>Ielādē…</p>
            )}
            <button className="btn" onClick={() => setOpen(false)}>Aizvērt</button>
          </div>
        </div>
      )}
    </>
  )
}

const TvExtras = ({ compact }: { compact: boolean }) => {
  const [problem, setProblem] = useState('')
  useEffect(() => {
    const id = setInterval(() => setProblem(tvProblem()), 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <>
      {problem && <div className="absolute top-4 left-4 rounded-lg bg-rose-900 px-4 py-2">{problem}</div>}
      <HostLink compact={compact} />
    </>
  )
}

export default TvExtras
