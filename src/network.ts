export type GameMode = 'daily' | 'overstimulated'
export type LeaderboardRow = {
  nickname: string
  score: number
  time_ms: number
  mode?: GameMode
  day_ist?: string
}
export type ScoreSubmission = {
  mode: GameMode
  nickname: string
  score: number
  time_ms: number
}

const LOCAL_KEY = 'low-battery-local-scores'

function localRows(mode?: GameMode, dayIst?: string): LeaderboardRow[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]')
    if (!Array.isArray(stored)) return []
    return stored.filter((row): row is LeaderboardRow =>
      row && typeof row === 'object'
      && typeof row.nickname === 'string'
      && typeof row.score === 'number'
      && typeof row.time_ms === 'number'
      && (!mode || row.mode === mode)
      && (!dayIst || row.day_ist === dayIst))
      .sort((a, b) => b.score - a.score || a.time_ms - b.time_ms)
      .slice(0, 10)
  } catch {
    return []
  }
}

export async function getLeaderboard(mode: GameMode, dayIst: string): Promise<LeaderboardRow[]> {
  try {
    const params = new URLSearchParams({ mode, day_ist: dayIst })
    const response = await fetch(`/api/score?${params}`, { signal: AbortSignal.timeout(2500) })
    if (!response.ok) return localRows(mode, dayIst)
    const data: unknown = await response.json()
    if (!data || typeof data !== 'object' || !Array.isArray((data as { rows?: unknown }).rows)) {
      return localRows(mode, dayIst)
    }
    return (data as { rows: LeaderboardRow[] }).rows
  } catch {
    return localRows(mode, dayIst)
  }
}

export async function submitScore(submission: ScoreSubmission, dayIst: string): Promise<boolean> {
  const row: LeaderboardRow = { ...submission, day_ist: dayIst }
  try {
    const response = await fetch('/api/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submission),
      signal: AbortSignal.timeout(2500),
    })
    if (response.ok) {
      saveLocalScore(row)
      return true
    }
  } catch {
    // Keep the game playable and the score local when the score API is unavailable.
  }
  saveLocalScore(row)
  return false
}

export function saveLocalScore(row: LeaderboardRow) {
  try {
    const rows = localRows()
    rows.push(row)
    rows.sort((a, b) => b.score - a.score || a.time_ms - b.time_ms)
    localStorage.setItem(LOCAL_KEY, JSON.stringify(rows.slice(0, 100)))
  } catch {
    // Storage may be disabled; scoring remains independent from persistence.
  }
}

export function getLocalLeaderboard(mode: GameMode, dayIst: string) {
  return localRows(mode, dayIst)
}
