/** Days are stored as local 'YYYY-MM-DD' strings, so a day never shifts with time zones. */
export const toDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const today = () => toDay(new Date())
export const dayNum = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d) / 86400000
}
export const fromNum = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10)
export const addDays = (day: string, n: number) => fromNum(dayNum(day) + n)
export const label = (day: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(dayNum(day) * 86400000))
export const friendly = (day: string) => {
  const diff = dayNum(today()) - dayNum(day)
  return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : day.slice(0, 4) === today().slice(0, 4) ? label(day) : label(day, { day: 'numeric', month: 'short', year: 'numeric' })
}
