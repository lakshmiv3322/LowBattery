export type LeaderboardRow = { name: string; score: number }

const LOCAL_KEY = 'low-battery-scores'

export async function getDailyLeaderboard(): Promise<LeaderboardRow[]> {
  try {
    const response = await fetch('/api/daily', { signal: AbortSignal.timeout(2500) })
    if (!response.ok) return []
    const data = await response.json()
    return Array.isArray(data.rows) ? data.rows : []
  } catch {
    return []
  }
}

export async function submitDailyScore(score: number): Promise<boolean> {
  try {
    const response = await fetch('/api/daily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ score }),
      signal: AbortSignal.timeout(2500),
    })
    return response.ok
  } catch {
    return false
  }
}

export function saveLocalScore(score: number) {
  const rows = getLocalLeaderboard()
  rows.push({ name: 'YOU', score })
  rows.sort((a, b) => b.score - a.score)
  localStorage.setItem(LOCAL_KEY, JSON.stringify(rows.slice(0, 10)))
}

export function getLocalLeaderboard(): LeaderboardRow[] {
  try {
    const rows = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]')
    return Array.isArray(rows) ? rows.slice(0, 10) : []
  } catch {
    return []
  }
}
