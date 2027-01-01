import { StrictMode, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useLiveQuery } from 'dexie-react-hooks'
import { LayoutDashboard, TrendingDown, Utensils } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { db, defaults } from './lib/db'
import { weeklyCheck } from './lib/check'
import { useToday } from './ui/bits'
import { FoodPage } from './ui/Food'
import { ProgressPage } from './ui/Progress'
import { Dashboard } from './ui/Dashboard'
import { SettingsScreen, Setup } from './ui/Settings'
import { applyTheme } from './lib/theme'
import './style.css'

const TABS = [['Dashboard', LayoutDashboard], ['Food', Utensils], ['Progress', TrendingDown]] as const
type Tab = (typeof TABS)[number][0]

function App() {
  const today = useToday()
  const [tab, setTab] = useState<Tab>('Dashboard')
  const [settings, setSettings] = useState(false)
  const openSettings = useCallback(() => setSettings(true), [])
  const closeSettings = useCallback(() => setSettings(false), [])
  const pane = useRef<HTMLElement>(null)
  const [day, setDay] = useState<string | null>(null) // null follows today, even past midnight
  const [toast, setToast] = useState('')
  const [broken, setBroken] = useState(false)
  const timer = useRef(0)
  const say = useCallback((t: string) => { setToast(t); clearTimeout(timer.current); timer.current = window.setTimeout(() => setToast(''), 3500) }, [])
  const stored = useLiveQuery(async () => { try { return (await db.settings.get('main')) ?? defaults() } catch { setBroken(true); return undefined } }, [])
  const { needRefresh: [update], updateServiceWorker } = useRegisterSW()
  const done = stored?.done
  useEffect(() => { if (done) void weeklyCheck(today) }, [today, done, stored?.mode])
  useEffect(() => { pane.current?.scrollTo(0, 0) }, [tab, day])
  const look = stored?.look, accent = stored?.accent
  useEffect(() => { if (stored) applyTheme(look, accent) }, [!stored, look, accent])

  if (broken) return <main className="pane"><div className="page"><h1 className="pagetitle">Storage is blocked</h1><p>This app saves everything on your phone and can’t do that here. Turn off private browsing, then open it again.</p></div></main>
  if (!stored) return null
  const note = toast && <div className="toast" role="status">{toast}</div>
  if (!done) return <><Setup s={stored} today={today} say={say} />{note}</>
  return (<>
    <main className="pane" ref={pane}><div className="page">
      {update && <div className="notice"><p>A new version is ready.</p><button className="plain" onClick={() => updateServiceWorker(true)}>Update</button></div>}
      {tab === 'Dashboard' && <Dashboard today={today} settings={stored} say={say} onSettings={openSettings} go={t => { if (t === 'Food') setDay(null); setTab(t) }} />}
      {tab === 'Food' && <FoodPage day={day ?? today} today={today} setDay={d => setDay(d === today ? null : d)} settings={stored} say={say} onSettings={openSettings} />}
      {tab === 'Progress' && <ProgressPage today={today} settings={stored} say={say} onSettings={openSettings} />}
    </div></main>
    <nav className="tabs" aria-label="Pages">{TABS.map(([t, Icon]) => <button key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => setTab(t)}><Icon />{t}</button>)}</nav>
    {settings && <SettingsScreen s={stored} today={today} say={say} onClose={closeSettings} />}
    {note}
  </>)
}
// iPhones can leave the page nudged up after the keyboard closes. Put it back.
document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement?.matches('input')) window.scrollTo(0, 0) }, 60))

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
