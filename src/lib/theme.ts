import type { Accent, Look } from './db'
export const LOOKS: [Look, string][] = [['dark', 'Dark'], ['black', 'Black'], ['light', 'Light']]
/** Blue for everything but the macros, which have their own colours. */
const ACCENT: Accent = 'blue'

export function applyTheme(look: Look = 'dark', accent: Accent = ACCENT) {
  const root = document.documentElement
  root.dataset.look = look
  root.dataset.accent = accent
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim())
  // Remembered separately so the right colours show before the app has loaded.
  try { localStorage.setItem('theme', JSON.stringify([look, accent])) } catch { /* not essential */ }
}
