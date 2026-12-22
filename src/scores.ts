const BEST_KEY = 'low-battery-best-scores'
const BEST_STARS_KEY = 'low-battery-best-stars'
const DAILY_STREAK_KEY = 'low-battery-daily-streak'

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

export function getBestStars(placeId: string) {
  if (typeof localStorage === 'undefined') return 0
  return readScores(BEST_STARS_KEY)[placeId] ?? 0
}

export function saveBestStars(placeId: string, stars: number) {
  if (typeof localStorage === 'undefined' || !Number.isInteger(stars) || stars < 1 || stars > 3) return false
  const bests = readScores(BEST_STARS_KEY)
  if (stars <= (bests[placeId] ?? 0)) return false
  bests[placeId] = stars
  try {
    localStorage.setItem(BEST_STARS_KEY, JSON.stringify(bests))
    return true
  } catch {
    return false
  }
}

function readScores(key: string): Record<string, number> {
  try {
    const stored = localStorage.getItem(key)
    if (!stored) return {}
    const parsed: unknown = JSON.parse(stored)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, number] =>
        typeof entry[1] === 'number' && Number.isInteger(entry[1]) && entry[1] >= 0),
    )
  } catch {
    return {}
  }
}

type DailyStreak = { lastDate: string; streak: number }

function readStreak(): DailyStreak {
  try {
    const stored = localStorage.getItem(DAILY_STREAK_KEY)
    if (!stored) return { lastDate: '', streak: 0 }
    const parsed: unknown = JSON.parse(stored)
    if (!parsed || typeof parsed !== 'object') return { lastDate: '', streak: 0 }
    const value = parsed as Partial<DailyStreak>
    if (typeof value.lastDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value.lastDate)
      || !Number.isInteger(value.streak) || (value.streak ?? 0) < 1) {
      return { lastDate: '', streak: 0 }
    }
    return { lastDate: value.lastDate, streak: value.streak! }
  } catch {
    return { lastDate: '', streak: 0 }
  }
}

function followingDay(day: string) {
  const timestamp = Date.parse(`${day}T00:00:00.000Z`)
  return Number.isFinite(timestamp) ? new Date(timestamp + 86400000).toISOString().slice(0, 10) : ''
}

export function getDailyStreak(today: string) {
  if (typeof localStorage === 'undefined') return 0
  const saved = readStreak()
  return saved.lastDate === today || followingDay(saved.lastDate) === today ? saved.streak : 0
}

export function recordDailyWin(today: string) {
  const saved = typeof localStorage === 'undefined' ? { lastDate: '', streak: 0 } : readStreak()
  if (saved.lastDate === today) return saved.streak
  const streak = followingDay(saved.lastDate) === today ? saved.streak + 1 : 1
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DAILY_STREAK_KEY, JSON.stringify({ lastDate: today, streak }))
    }
  } catch {
    return streak
  }
  return streak
}

export function escapeStars(collected: number, total: number, battery: number) {
  if (total > 0 && collected >= total && battery >= 25) return 3
  if (collected >= 2 || battery >= 50) return 2
  return 1
}
