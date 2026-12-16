import { useEffect, useRef, useState } from 'react'
import { Scanner } from '../lib/scanner'
import { Screen } from './bits'
import { normalise } from '../lib/off'

export default function ScanView({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null), scanner = useRef<Scanner | null>(null), done = useRef(onCode)
  done.current = onCode
  const [status, setStatus] = useState({ text: '', failed: false })
  const [canZoom, setCanZoom] = useState(false), [zoomed, setZoomed] = useState(false), [typed, setTyped] = useState('')
  useEffect(() => {
    const s = new Scanner(video.current!, {
      onCode: c => done.current(c), onStatus: (text, failed = false) => setStatus({ text, failed }),
      onZoom: can => { setCanZoom(can); setZoomed(false) },
    })
    scanner.current = s
    void s.open()
    return () => s.destroy()
  }, [])
  const photo = async (file?: File) => {
    if (!file) return
    setStatus({ text: 'Reading the photo…', failed: false })
    const code = await scanner.current!.photo(file).catch(() => null)
    if (code) onCode(code); else setStatus({ text: 'No barcode found in that photo. Try closer, in better light.', failed: false })
  }
  return (
    <Screen title="Scan barcode" onClose={onClose}>
      <div className="cam"><video ref={video} playsInline muted autoPlay /><div className="frame" aria-hidden="true" />
        {canZoom && <button className="zoom" aria-pressed={zoomed} onClick={() => { void scanner.current?.zoom(zoomed ? 1 : 2); setZoomed(!zoomed) }}>{zoomed ? '2×' : '1×'}</button>}</div>
      <p role="status" className="camstatus">{status.text}</p>
      {status.failed && <button className="primary wide" onClick={() => scanner.current?.open()}>Try the camera again</button>}
      <label className="btn wide">Use a photo instead<input type="file" accept="image/*" capture="environment" onChange={e => { void photo(e.target.files?.[0]); e.target.value = '' }} /></label>
      <form className="typed" onSubmit={e => { e.preventDefault(); const c = typed.replace(/\D/g, ''); if (c.length < 8 || c.length > 14) setStatus({ text: 'A barcode has 8 to 14 digits.', failed: false }); else onCode(normalise(c)) }}>
        <input inputMode="numeric" autoComplete="off" aria-label="Barcode number" placeholder="Or type the number" value={typed} onChange={e => setTyped(e.target.value)} /><button>Look up</button>
      </form>
    </Screen>
  )
}
