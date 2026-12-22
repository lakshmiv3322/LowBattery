export type HostPoint = [number, number]
export type HostNpcCounter = { id: number; waypoints: HostPoint[] }
export type HostSuggestion = {
  habit: string
  counter: string
  taunt: string
  npcs: HostNpcCounter[]
  traps: HostPoint[]
}
export type HostTelemetry = {
  runId: string
  levelId: string
  mode: 'daily' | 'overstimulated'
  pathHeatmap: number[][]
  favoriteQuietZone: string | null
  firstMoveDirection: string | null
  genuineMomentsOrder: string[]
  burnedOutAt: HostPoint | null
  previousCounterWorked: boolean | null
  quietZoneVisits: Record<string, number>
  counterTriggered: boolean
  outcome: 'escaped' | 'burned' | 'timed-out'
}
export type HostMemory = {
  lastCounters: string[]
  runs?: {
    favoriteQuietZone: string | null
    firstMoveDirection: string | null
    counterWorked: boolean | null
    outcome: HostTelemetry['outcome']
    topTiles: HostPoint[]
  }[]
}
export type HostAdaptation = HostSuggestion & {
  runId: string
  status: 'VERIFIED' | 'FALLBACK'
  line: string
  lastCounterResult: string
}
export type HostLevel = {
  id: string
  tiles: string[]
  spawn: { x: number; y: number }
  exit: { x: number; y: number }
  quietZones: { name: string; x: number; y: number; w: number; h: number }[]
  moments: { id: string; x: number; y: number }[]
  npcs: { waypoints: { x: number; y: number }[] }[]
}

export type ValidationResult =
  | { ok: true; suggestion: HostSuggestion }
  | { ok: false; reason: string }

const WIDTH = 20
const HEIGHT = 14
const MAX_TRAPS = 4

function isIntegerPoint(point: unknown): point is HostPoint {
  return Array.isArray(point)
    && point.length === 2
    && Number.isInteger(point[0])
    && Number.isInteger(point[1])
    && point[0] >= 0
    && point[0] < WIDTH
    && point[1] >= 0
    && point[1] < HEIGHT
}

function isQuietTile(level: HostLevel, x: number, y: number) {
  return level.quietZones.some((zone) => x >= zone.x && x < zone.x + zone.w && y >= zone.y && y < zone.y + zone.h)
}

function isSpecialTile(level: HostLevel, x: number, y: number) {
  return (level.spawn.x === x && level.spawn.y === y)
    || (level.exit.x === x && level.exit.y === y)
    || level.moments.some((moment) => moment.x === x && moment.y === y)
    || isQuietTile(level, x, y)
}

function isWalkable(level: HostLevel, x: number, y: number) {
  return isIntegerPoint([x, y]) && level.tiles[y][x] !== '#' && level.tiles[y][x] !== 'T'
}

function pathBetween(level: HostLevel, start: HostPoint, end: HostPoint): HostPoint[] | null {
  const queue: HostPoint[] = [start]
  const parent = new Map<string, string | null>([[`${start[0]},${start[1]}`, null]])
  const directions: HostPoint[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  while (queue.length) {
    const [x, y] = queue.shift()!
    if (x === end[0] && y === end[1]) {
      const path: HostPoint[] = []
      let key: string | null = `${x},${y}`
      while (key) {
        const [px, py] = key.split(',').map(Number)
        path.push([px, py])
        key = parent.get(key) ?? null
      }
      return path.reverse()
    }
    for (const [dx, dy] of directions) {
      const nx = x + dx
      const ny = y + dy
      const nextKey = `${nx},${ny}`
      if (!isWalkable(level, nx, ny) || parent.has(nextKey)) continue
      parent.set(nextKey, `${x},${y}`)
      queue.push([nx, ny])
    }
  }
  return null
}

function levelIsWinnable(level: HostLevel) {
  const targets = [...level.moments.map(({ x, y }) => [x, y] as HostPoint), [level.exit.x, level.exit.y] as HostPoint]
  let current: HostPoint = [level.spawn.x, level.spawn.y]
  for (const target of targets) {
    const path = pathBetween(level, current, target)
    if (!path) return false
    current = target
  }
  return true
}

function topVisitedTiles(heatmap: number[][]): HostPoint[] {
  return heatmap.flatMap((row, y) => row.map((count, x) => ({ count, point: [x, y] as HostPoint })))
    .sort((a, b) => b.count - a.count)
    .filter((entry) => entry.count > 0)
    .slice(0, 5)
    .map((entry) => entry.point)
}

export function validateHostTelemetry(raw: unknown, level: HostLevel): HostTelemetry | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const value = raw as Record<string, unknown>
  if (value.mode !== 'daily' && value.mode !== 'overstimulated') return null
  if (typeof value.runId !== 'string' || value.runId.length < 8 || value.runId.length > 80) return null
  if (value.levelId !== level.id || !Array.isArray(value.pathHeatmap) || value.pathHeatmap.length !== HEIGHT) return null
  const heatmap: number[][] = []
  for (const row of value.pathHeatmap) {
    if (!Array.isArray(row) || row.length !== WIDTH) return null
    if (!row.every((count) => Number.isInteger(count) && count >= 0 && count <= 100000)) return null
    heatmap.push(row as number[])
  }
  if (!(value.favoriteQuietZone === null || (typeof value.favoriteQuietZone === 'string'
    && level.quietZones.some((zone) => zone.name === value.favoriteQuietZone)))) return null
  if (!(value.firstMoveDirection === null || ['up', 'down', 'left', 'right', 'up-left', 'up-right', 'down-left', 'down-right'].includes(String(value.firstMoveDirection)))) return null
  if (!Array.isArray(value.genuineMomentsOrder)
    || !value.genuineMomentsOrder.every((id) => typeof id === 'string' && level.moments.some((moment) => moment.id === id))) return null
  if (!(value.burnedOutAt === null || isIntegerPoint(value.burnedOutAt))) return null
  if (!(value.previousCounterWorked === null || typeof value.previousCounterWorked === 'boolean')) return null
  if (!value.quietZoneVisits || typeof value.quietZoneVisits !== 'object' || Array.isArray(value.quietZoneVisits)) return null
  const quietZoneVisits = value.quietZoneVisits as Record<string, unknown>
  if (Object.entries(quietZoneVisits).some(([name, count]) =>
    !level.quietZones.some((zone) => zone.name === name) || !Number.isInteger(count) || (count as number) < 0 || (count as number) > 10000)) return null
  if (typeof value.counterTriggered !== 'boolean' || !['escaped', 'burned', 'timed-out'].includes(String(value.outcome))) return null
  return {
    runId: value.runId,
    levelId: level.id,
    mode: value.mode,
    pathHeatmap: heatmap,
    favoriteQuietZone: value.favoriteQuietZone as string | null,
    firstMoveDirection: value.firstMoveDirection as string | null,
    genuineMomentsOrder: value.genuineMomentsOrder as string[],
    burnedOutAt: value.burnedOutAt as HostPoint | null,
    previousCounterWorked: value.previousCounterWorked as boolean | null,
    quietZoneVisits: quietZoneVisits as Record<string, number>,
    counterTriggered: value.counterTriggered,
    outcome: value.outcome as HostTelemetry['outcome'],
  }
}

export function validateHostSuggestion(
  level: HostLevel,
  raw: unknown,
  heatmap: number[][],
): ValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'response must be a JSON object' }
  const value = raw as Record<string, unknown>
  if (typeof value.habit !== 'string' || typeof value.counter !== 'string' || typeof value.taunt !== 'string') {
    return { ok: false, reason: 'habit, counter, and taunt must be strings' }
  }
  if (value.habit.length > 120 || value.counter.length > 160 || value.taunt.length > 120) {
    return { ok: false, reason: 'text fields exceed their length limits' }
  }
  if (!Array.isArray(value.npcs) || !Array.isArray(value.traps)) {
    return { ok: false, reason: 'npcs and traps must be arrays' }
  }
  if (value.traps.length > MAX_TRAPS) return { ok: false, reason: `no more than ${MAX_TRAPS} traps are allowed` }

  const npcs: HostNpcCounter[] = []
  const npcIds = new Set<number>()
  for (const rawNpc of value.npcs) {
    if (!rawNpc || typeof rawNpc !== 'object' || Array.isArray(rawNpc)) return { ok: false, reason: 'NPC entry must be an object' }
    const npc = rawNpc as Record<string, unknown>
    if (!Number.isInteger(npc.id) || (npc.id as number) < 0 || (npc.id as number) >= level.npcs.length || npcIds.has(npc.id as number)) {
      return { ok: false, reason: 'NPC ids must be unique valid level NPC indices' }
    }
    if (!Array.isArray(npc.waypoints) || npc.waypoints.length < 2 || npc.waypoints.length > 12) {
      return { ok: false, reason: `NPC ${npc.id} must have between 2 and 12 waypoints` }
    }
    const waypoints: HostPoint[] = []
    for (const point of npc.waypoints) {
      if (!isIntegerPoint(point)) return { ok: false, reason: `NPC ${npc.id} has an out-of-bounds or non-integer waypoint` }
      if (!isWalkable(level, point[0], point[1]) || isSpecialTile(level, point[0], point[1])) {
        return { ok: false, reason: `NPC ${npc.id} waypoint is on a wall or protected tile` }
      }
      waypoints.push([point[0], point[1]])
    }
    const origin = level.npcs[npc.id as number].waypoints[0]
    let previous: HostPoint = [origin.x, origin.y]
    for (const point of waypoints) {
      if (!pathBetween(level, previous, point)) return { ok: false, reason: `NPC ${npc.id} has consecutive waypoints without a walkable path` }
      previous = point
    }
    if (!pathBetween(level, previous, waypoints[0])) return { ok: false, reason: `NPC ${npc.id} loop cannot return to its first waypoint` }
    npcIds.add(npc.id as number)
    npcs.push({ id: npc.id as number, waypoints })
  }

  const traps: HostPoint[] = []
  const trapKeys = new Set<string>()
  for (const point of value.traps) {
    if (!isIntegerPoint(point)) return { ok: false, reason: 'trap coordinates must be in-bounds integer tile pairs' }
    if (!isWalkable(level, point[0], point[1]) || isSpecialTile(level, point[0], point[1])) {
      return { ok: false, reason: 'trap is on a wall or protected tile' }
    }
    const key = `${point[0]},${point[1]}`
    if (trapKeys.has(key)) return { ok: false, reason: 'trap coordinates must be unique' }
    trapKeys.add(key)
    traps.push([point[0], point[1]])
  }

  if (!levelIsWinnable(level)) return { ok: false, reason: 'base level route is not winnable' }
  const topTiles = topVisitedTiles(heatmap)
  if (topTiles.length === 0) return { ok: false, reason: 'telemetry has no visited tiles' }
  const covered = new Set(traps.map(([x, y]) => `${x},${y}`))
  for (const npc of npcs) {
    let previous: HostPoint = [level.npcs[npc.id].waypoints[0].x, level.npcs[npc.id].waypoints[0].y]
    for (const waypoint of [...npc.waypoints, npc.waypoints[0]]) {
      for (const [x, y] of pathBetween(level, previous, waypoint) ?? []) covered.add(`${x},${y}`)
      previous = waypoint
    }
  }
  if (!topTiles.some(([x, y]) => covered.has(`${x},${y}`))) {
    return { ok: false, reason: 'new traps or NPC routes miss all top-five visited tiles' }
  }

  return {
    ok: true,
    suggestion: {
      habit: value.habit.trim(),
      counter: value.counter.trim(),
      taunt: value.taunt.trim(),
      npcs,
      traps,
    },
  }
}

export function fallbackHostSuggestion(level: HostLevel, heatmap: number[][], aggressive = false): HostSuggestion {
  const topTiles = topVisitedTiles(heatmap)
  const safeTiles: HostPoint[] = []
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (isWalkable(level, x, y) && !isSpecialTile(level, x, y)) safeTiles.push([x, y])
    }
  }
  const visitedKeys = new Set(topTiles.map(([x, y]) => `${x},${y}`))
  const safeVisited = topTiles.filter(([x, y]) => safeTiles.some(([sx, sy]) => sx === x && sy === y))
  const routeOptions = level.npcs.flatMap((candidate, id) => {
    const start: HostPoint = [candidate.waypoints[0].x, candidate.waypoints[0].y]
    const direct = safeVisited.map((target) => {
      const path = pathBetween(level, start, target)
      const coversHotTile = path?.some(([x, y]) => visitedKeys.has(`${x},${y}`)) ?? false
      return { id, start, target, waypoints: [target, start], path, coversHotTile }
    })
    const viaSpecial = safeVisited.length ? [] : topTiles.flatMap(([x, y]) => [
      [[x - 1, y], [x + 1, y]],
      [[x, y - 1], [x, y + 1]],
    ].flatMap(([a, b]) => {
      const first = a as HostPoint
      const second = b as HostPoint
      if (!safeTiles.some(([sx, sy]) => sx === first[0] && sy === first[1])
        || !safeTiles.some(([sx, sy]) => sx === second[0] && sy === second[1])) return []
      const approach = pathBetween(level, start, first)
      const crossing = pathBetween(level, first, second)
      if (!approach || !crossing || !pathBetween(level, second, first)) return []
      const coversHotTile = [...approach, ...crossing].some(([px, py]) => px === x && py === y)
      return coversHotTile ? [{
        id,
        start,
        target: second,
        waypoints: [first, second],
        path: [...approach, ...crossing],
        coversHotTile,
      }] : []
    }))
    return [...direct, ...viaSpecial]
      .filter((option) => option.path && option.path.length >= 2 && option.coversHotTile)
  })
    .sort((a, b) => a.path!.length - b.path!.length)
  const routes = aggressive
    ? routeOptions.filter((option, index) => routeOptions.findIndex((candidate) => candidate.id === option.id) === index).slice(0, 3)
    : routeOptions.slice(0, 1)
  if (!safeVisited.length && !routes.length) {
    return {
      habit: 'You kept exploring the room.',
      counter: 'The room will give you space this time.',
      taunt: 'No pressure. Take the room at your pace.',
      npcs: [],
      traps: [],
    }
  }

  const safeTraps = topTiles
    .filter(([x, y]) => isWalkable(level, x, y) && !isSpecialTile(level, x, y))
    .slice(0, MAX_TRAPS)
  const npcs: HostNpcCounter[] = []
  for (const route of routes) npcs.push({ id: route.id, waypoints: route.waypoints })
  const traps = safeTraps.slice(0, aggressive ? MAX_TRAPS : 2)
  if (!traps.length && !npcs.length) {
    return {
      habit: 'You kept exploring the room.',
      counter: 'The room will give you space this time.',
      taunt: 'No pressure. Take the room at your pace.',
      npcs: [],
      traps: [],
    }
  }
  return {
    habit: 'You often return to the same part of the room.',
    counter: 'The Host noticed your shortcut and left an awkward icebreaker there.',
    taunt: 'Oh, we saved you a spot in the conversation.',
    npcs,
    traps,
  }
}
