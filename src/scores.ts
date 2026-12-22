const BEST_KEY = 'low-battery-best-scores'

function readBests(): Record<string, number> {
  try {
    const stored = localStorage.getItem(BEST_KEY)
    if (!stored) return {}
    const parsed: unknown = JSON.parse(stored)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, number] =>
        typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] >= 0),
    )
  } catch {
    return {}
  }
}

export function getBestScore(placeId: string) {
  if (typeof localStorage === 'undefined') return 0
  return readBests()[placeId] ?? 0
}

export function saveBestScore(placeId: string, score: number) {
  if (typeof localStorage === 'undefined' || !Number.isFinite(score) || score < 0) return false
  const bests = readBests()
  if (score <= (bests[placeId] ?? 0)) return false
  bests[placeId] = Math.round(score)
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(bests))
    return true
  } catch {
    return false
  }
}
