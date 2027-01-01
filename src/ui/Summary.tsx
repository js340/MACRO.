import type { Targets } from '../lib/check'
import { fmt, NAMES, type Totals } from '../lib/nutrition'
import { Bar, type Tone } from './bits'

export const MACROS = [['kcal', 'Calories', '', 'kcal'], ['protein', 'Protein', ' g', 'p'], ['carbs', 'Carbs', ' g', 'c'], ['fat', 'Fat', ' g', 'f']] as const satisfies readonly (readonly [string, string, string, Tone])[]

/** Calories, protein, carbs and fat against their targets. Without targets, just what was eaten. */
export function MacroSummary({ totals, targets }: { totals: Totals; targets: Targets | null }) {
  const { sum, missing } = totals
  const left = targets ? Math.round(targets.kcal - sum.kcal) : 0
  const gaps = missing.filter(k => k !== 'kcal')
  return (<section className="summary card" aria-label="Totals">
    <div className="macro4">
      {MACROS.map(([k, name, unit, tone]) => (
        <div key={k} className={'m ' + tone}>
          <span className="ml">{name}</span>
          <span className="mv"><b>{fmt(sum[k])}</b>{targets && <small> / {fmt(targets[k])}{unit}</small>}{!targets && unit && <small>{unit}</small>}</span>
          {targets && <Bar value={sum[k]} max={targets[k]} tone={tone} over={k === 'protein' ? false : undefined} label={`${fmt(sum[k])} of ${fmt(targets[k])}${unit} ${name.toLowerCase()}`} />}
        </div>
      ))}
    </div>
    {targets && <p className="left"><span className={left < 0 ? 'over' : undefined}><b>{fmt(Math.abs(left))}</b> kcal {left < 0 ? 'over' : 'left'}</span>
      <span className="dim">{sum.protein < targets.protein ? `${fmt(targets.protein - sum.protein)} g protein to go` : 'Protein goal reached'}</span></p>}
    {gaps.length > 0 && <p className="hint">Some foods don’t list {gaps.map(k => NAMES[k].toLowerCase()).join(' or ')}, so the real total may be higher.</p>}
  </section>)
}
