type RequestLike = {
  method?: string
  body?: unknown
}

type ResponseLike = {
  status(code: number): ResponseLike
  json(body: unknown): void
}

async function readJson(request: RequestLike) {
  if (request.body && typeof request.body === 'object') return request.body as { score?: number }
  return {}
}

export default async function handler(request: RequestLike, response: ResponseLike) {
  const method = request.method || 'GET'
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!url || !key) {
    if (method === 'GET') return response.status(200).json({ rows: [] })
    return response.status(503).json({ error: 'Leaderboard unavailable' })
  }

  const headers = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
  }

  if (method === 'GET') {
    try {
      const result = await fetch(`${url}/rest/v1/daily_scores?select=name,score&order=score.desc&limit=10`, { headers })
      if (!result.ok) throw new Error('Supabase request failed')
      const rows = await result.json()
      return response.status(200).json({ rows })
    } catch {
      return response.status(200).json({ rows: [] })
    }
  }

  if (method === 'POST') {
    const body = await readJson(request)
    const score = Number(body.score)
    if (!Number.isFinite(score) || score < 0 || score > 100000) {
      return response.status(400).json({ error: 'Invalid score' })
    }
    try {
      const result = await fetch(`${url}/rest/v1/daily_scores`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({ name: 'YOU', score: Math.round(score), day: new Date().toISOString().slice(0, 10) }),
      })
      if (!result.ok) throw new Error('Supabase request failed')
      return response.status(200).json({ saved: true })
    } catch {
      return response.status(503).json({ error: 'Leaderboard unavailable' })
    }
  }

  return response.status(405).json({ error: 'Method not allowed' })
}
