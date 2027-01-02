import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Settings as Gear, X } from 'lucide-react'
import { num } from '../lib/nutrition'
import { today } from '../lib/dates'

/** Today's date, kept right when the app stays open past midnight. */
export function useToday() {
  const [day, set] = useState(today)
  useEffect(() => {
    const check = () => set(today())
    const t = setInterval(check, 30000)
    document.addEventListener('visibilitychange', check)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check) }
  }, [])
  return day
}

/**
 * iPhones only bring up the keyboard during a tap. Call this in the tap; when the real input appears and is
 * focused, the keyboard moves across to it.
 */
export function holdKeyboard() {
  const i = document.createElement('input')
  i.className = 'kb-hold'; i.tabIndex = -1; i.setAttribute('aria-hidden', 'true')
  document.body.append(i)
  i.focus()
  setTimeout(() => i.remove(), 1500)
}

export function Screen({ title, onClose, children, closeLabel = 'Close' }: { title: string; onClose: () => void; children: ReactNode; closeLabel?: string }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Only the top screen closes.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && [...document.querySelectorAll('.screen')].at(-1) === box.current) { e.stopImmediatePropagation(); onClose() } }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose])
  return createPortal(
    <div className="screen" ref={box} role="dialog" aria-modal="true" aria-label={title}>
      <header className="bar"><h1>{title}</h1>{closeLabel === 'Close' ? <button className="icon" aria-label="Close" onClick={onClose}><X /></button> : <button className="plain" onClick={onClose}>{closeLabel}</button>}</header>
      <div className="body"><div className="page">{children}</div></div>
    </div>, document.body)
}

export const GearButton = ({ onClick }: { onClick: () => void }) => <button className="icon" aria-label="Settings" onClick={onClick}><Gear /></button>

/** wrap: separate chips for longer or uneven labels. Otherwise one joined control. */
export function Choice<T extends string | number>({ label, value, options, onChange, wrap }: { wrap?: boolean; label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className={wrap ? 'choice wrap' : 'choice'} role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  )
}

/** Number box that only saves sensible values, when you leave it or press return. */
export function NumField({ label, value, unit, min, max, dp = 0, hint, onSave }: { label: string; value: number; unit: string; min: number; max: number; dp?: number; hint?: ReactNode; onSave: (v: number) => void }) {
  const id = useId()
  const show = String(Math.round(value * 10 ** dp) / 10 ** dp)
  const [text, set] = useState(show)
  const [bad, setBad] = useState(false)
  useEffect(() => { set(show); setBad(false) }, [show])
  const commit = () => {
    const v = num(text)
    if (v === null || v < min || v > max) { setBad(true); return }
    setBad(false)
    if (text !== show) onSave(v)
  }
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="withunit"><input id={id} inputMode="decimal" autoComplete="off" value={text} aria-invalid={bad} onChange={e => set(e.target.value)} onBlur={commit} onKeyDown={e => e.key === 'Enter' && e.currentTarget.blur()} /><span>{unit}</span></div>
      {bad ? <p className="error">Enter a number from {min} to {max}.</p> : hint && <p className="hint">{hint}</p>}
    </div>
  )
}

/** over: whether going past max is a problem. It isn't for protein. */
export type Tone = 'kcal' | 'p' | 'c' | 'f'
export const Bar = ({ value, max, label, tone, over = value > max * 1.005 }: { value: number; max: number; label: string; tone?: Tone; over?: boolean }) => (
  <div className={'meter' + (tone ? ' ' + tone : '') + (over ? ' over' : '')} role="img" aria-label={label}><i style={{ width: `${Math.min(100, max ? (value / max) * 100 : 0)}%` }} /></div>
)
