/** A tiny line for dashboard cards, with an optional shaded range behind it. */
export function Spark({ values, band }: { values: number[]; band?: [number, number][] }) {
  if (values.length < 2) return <svg className="spark" viewBox="0 0 100 32" aria-hidden="true" />
  const all = [...values, ...(band?.flat() ?? [])]
  const lo = Math.min(...all), hi = Math.max(...all), span = hi - lo || 1
  const x = (i: number) => (i / (values.length - 1)) * 100
  const y = (v: number) => 30 - ((v - lo) / span) * 28
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const area = band && band.length === values.length
    ? band.map(([a], i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(a).toFixed(1)}`).join('')
      + band.map((_, i) => band.length - 1 - i).map(i => `L${x(i).toFixed(1)},${y(band[i][1]).toFixed(1)}`).join('') + 'Z'
    : ''
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      {area && <path d={area} fill="var(--accent)" opacity=".16" />}
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}
