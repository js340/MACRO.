export type Diet = 'balanced' | 'lowfat' | 'lowcarb' | 'keto'
export const DIETS: [Diet, string][] = [['balanced', 'Balanced'], ['lowfat', 'Lower fat'], ['lowcarb', 'Lower carb'], ['keto', 'Keto']]
const FAT_SHARE = { balanced: 0.3, lowfat: 0.2, lowcarb: 0.45 }
const KETO_CARBS = 30

export interface Macros { protein: number; carbs: number; fat: number }

/** Protein comes first, then the calories left are split into fat and carbs by diet style. */
export function macroTargets(kcal: number, protein: number, diet: Diet = 'balanced'): Macros {
  const rest = Math.max(0, kcal - protein * 4)
  if (diet === 'keto') {
    const carbs = Math.min(KETO_CARBS, rest / 4)
    return { protein, carbs: Math.round(carbs), fat: Math.round((rest - carbs * 4) / 9) }
  }
  const fat = Math.min(rest, kcal * FAT_SHARE[diet])
  return { protein, carbs: Math.round((rest - fat) / 4), fat: Math.round(fat / 9) }
}
