type RequestLike = {
  method?: string
  query?: Record<string, string | string[] | undefined>
  body?: unknown
}

type ResponseLike = {
  status(code: number): ResponseLike
  json(body: unknown): void
}

function dayInIst(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function validDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

function oneQueryValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function respondError(response: ResponseLike, status: number, error: string) {
  return response.status(status).json({ error })
}

export default async function handler(request: RequestLike, response: ResponseLike) {
  if (request.method !== 'POST' && request.method !== 'GET') {
    return respondError(response, 405, 'Method not allowed')
  }

  const url = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return respondError(response, 503, 'Score service unavailable')

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  }

  if (request.method === 'POST') {
    const body = request.body && typeof request.body === 'object' && !Array.isArray(request.body)
      ? request.body as Record<string, unknown>
      : {}
    const nickname = typeof body.nickname === 'string' ? body.nickname.trim() : ''
    const nicknameLength = Array.from(nickname).length
    if (nicknameLength < 2 || nicknameLength > 16 || /[\u0000-\u001f\u007f]/.test(nickname)) {
      return respondError(response, 400, 'Nickname must be 2–16 characters')
    }
    if (body.mode !== 'daily' && body.mode !== 'overstimulated') {
      return respondError(response, 400, 'Invalid score mode')
    }
    if (!Number.isSafeInteger(body.score) || (body.score as number) < 0 || (body.score as number) > 1000000) {
      return respondError(response, 400, 'Score must be an integer from 0 to 1,000,000')
    }
    if (!Number.isSafeInteger(body.time_ms) || (body.time_ms as number) < 0 || (body.time_ms as number) > 60000) {
      return respondError(response, 400, 'time_ms must be an integer from 0 to 60,000')
    }

    try {
      const result = await fetch(`${url}/rest/v1/scores`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=minimal' },
        body: JSON.stringify({
          day_ist: dayInIst(),
          mode: body.mode,
          nickname,
          score: body.score,
          time_ms: body.time_ms,
        }),
        signal: AbortSignal.timeout(4500),
      })
      if (!result.ok) {
        if (result.status === 429) return respondError(response, 503, 'Score service temporarily unavailable')
        return respondError(response, 503, 'Score service unavailable')
      }
      return response.status(201).json({ saved: true })
    } catch {
      return respondError(response, 503, 'Score service unavailable')
    }
  }

  const mode = oneQueryValue(request.query?.mode)
  const day = oneQueryValue(request.query?.day_ist)
  if (mode !== 'daily' && mode !== 'overstimulated') return respondError(response, 400, 'Invalid score mode')
  const dayIst = day ?? dayInIst()
  if (!validDay(dayIst)) return respondError(response, 400, 'Invalid day_ist')

  try {
    const params = new URLSearchParams({
      select: 'day_ist,mode,nickname,score,time_ms,created_at',
      day_ist: `eq.${dayIst}`,
      mode: `eq.${mode}`,
      order: 'score.desc,time_ms.asc,created_at.asc',
      limit: '10',
    })
    const result = await fetch(`${url}/rest/v1/scores?${params}`, {
      headers,
      signal: AbortSignal.timeout(4500),
    })
    if (!result.ok) return respondError(response, 503, 'Score service unavailable')
    return response.status(200).json({ rows: await result.json() })
  } catch {
    return respondError(response, 503, 'Score service unavailable')
  }
}
