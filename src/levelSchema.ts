import weddingJson from './levels/family-wedding.json' with { type: 'json' }
import mixerJson from './levels/tech-networking-mixer.json' with { type: 'json' }
import festJson from './levels/college-fest.json' with { type: 'json' }

export const GRID_WIDTH = 20
export const GRID_HEIGHT = 14
export const TILE_SIZE = 48
export const WORLD_WIDTH = GRID_WIDTH * TILE_SIZE
export const WORLD_HEIGHT = GRID_HEIGHT * TILE_SIZE

export type TilePoint = { x: number; y: number }
export type TileRect = { x: number; y: number; w: number; h: number }
export type QuietZone = TileRect & { name: string }
export type Moment = TilePoint & {
  id: string
  name: string
  kind: 'moment' | 'memory'
  points: number
}
export type Patrol = { name: string; waypoints: TilePoint[] }
export type PulseHazard = TileRect & {
  name: string
  period: number
  activeFor: number
  offset: number
}
export type LevelDefinition = {
  id: string
  title: string
  venue: string
  description: string
  tiles: string[]
  spawn: TilePoint
  exit: TilePoint
  quietZones: QuietZone[]
  npcs: Patrol[]
  moments: Moment[]
  hazards: PulseHazard[]
}

function isMomentKind(kind: string): kind is Moment['kind'] {
  return kind === 'moment' || kind === 'memory'
}

function parseLevel(source: Omit<LevelDefinition, 'moments'> & { moments: (Omit<Moment, 'kind'> & { kind: string })[] }): LevelDefinition {
  const moments = source.moments.map((moment) => {
    if (!isMomentKind(moment.kind)) {
      throw new Error(`Level "${source.id}" has an unknown collectible kind`)
    }
    return { ...moment, kind: moment.kind }
  })
  return { ...source, moments }
}

function assertLevel(level: LevelDefinition) {
  if (level.tiles.length !== GRID_HEIGHT || level.tiles.some((row) => row.length !== GRID_WIDTH)) {
    throw new Error(`Level "${level.id}" must have a ${GRID_WIDTH}x${GRID_HEIGHT} tile grid`)
  }
  if (level.npcs.length !== 3) throw new Error(`Level "${level.id}" must define exactly 3 small-talkers`)
  if (level.moments.filter((moment) => moment.kind === 'memory').length !== 1) {
    throw new Error(`Level "${level.id}" must define exactly one Core Memory`)
  }
  if (level.tiles.some((row) => /[^.#T]/.test(row))) throw new Error(`Level "${level.id}" has an unknown tile`)
}

export const levels: LevelDefinition[] = [parseLevel(weddingJson), parseLevel(mixerJson), parseLevel(festJson)]
levels.forEach(assertLevel)

export function getIstDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function hashSeed(value: string) {
  let seed = 2166136261
  for (const character of value) {
    seed ^= character.charCodeAt(0)
    seed = Math.imul(seed, 16777619)
  }
  return seed >>> 0
}

function seededRandom(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function hasWinningRoute(level: LevelDefinition) {
  const queue = [level.spawn]
  const visited = new Set([`${level.spawn.x},${level.spawn.y}`])
  while (queue.length) {
    const point = queue.shift()!
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = point.x + dx
      const y = point.y + dy
      const key = `${x},${y}`
      if (x < 0 || y < 0 || x >= GRID_WIDTH || y >= GRID_HEIGHT || visited.has(key) || isSolidTile(level, x, y)) continue
      visited.add(key)
      queue.push({ x, y })
    }
  }
  const quietZoneTiles = level.quietZones.map((zone) => ({ x: zone.x, y: zone.y }))
  return [level.exit, ...level.moments, ...quietZoneTiles].every((point) => visited.has(`${point.x},${point.y}`))
}

export function createDailyLevel(dayIst = getIstDateString()): LevelDefinition {
  const seed = hashSeed(dayIst)
  const random = seededRandom(seed)
  const base = levels[seed % levels.length]
  const level: LevelDefinition = structuredClone(base)
  level.id = `daily-${dayIst}`
  level.title = 'Daily Gathering'
  level.venue = `${base.venue} · ${dayIst}`
  level.description = `Today's shared room · ${dayIst} IST · the same layout for everyone.`

  const reserved = new Set<string>([
    `${level.spawn.x},${level.spawn.y}`,
    `${level.exit.x},${level.exit.y}`,
    ...level.moments.map((moment) => `${moment.x},${moment.y}`),
    ...level.npcs.flatMap((npc) => npc.waypoints.map((point) => `${point.x},${point.y}`)),
    ...level.quietZones.flatMap((zone) =>
      Array.from({ length: zone.h }, (_, dy) =>
        Array.from({ length: zone.w }, (_, dx) => `${zone.x + dx},${zone.y + dy}`)).flat()),
  ])
  const floorTiles: TilePoint[] = []
  for (let y = 1; y < GRID_HEIGHT - 1; y++) {
    for (let x = 1; x < GRID_WIDTH - 1; x++) {
      if (!isSolidTile(level, x, y) && !reserved.has(`${x},${y}`)) floorTiles.push({ x, y })
    }
  }

  for (let i = floorTiles.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[floorTiles[i], floorTiles[j]] = [floorTiles[j], floorTiles[i]]
  }

  const momentTiles = floorTiles.splice(0, level.moments.length)
  level.moments.forEach((moment, index) => {
    moment.x = momentTiles[index].x
    moment.y = momentTiles[index].y
  })

  const obstacleCandidates = floorTiles.filter((point) =>
    !level.moments.some((moment) => moment.x === point.x && moment.y === point.y))
  const maxObstacles = 5 + Math.floor(random() * 5)
  let placed = 0
  for (const point of obstacleCandidates) {
    if (placed >= maxObstacles) break
    const row = level.tiles[point.y]
    level.tiles[point.y] = `${row.slice(0, point.x)}T${row.slice(point.x + 1)}`
    if (hasWinningRoute(level)) placed++
    else level.tiles[point.y] = row
  }

  if (!hasWinningRoute(level)) throw new Error(`Generated daily level ${dayIst} is not winnable`)
  return level
}

export function tileCenter(point: TilePoint) {
  return { x: (point.x + 0.5) * TILE_SIZE, y: (point.y + 0.5) * TILE_SIZE }
}

export function isSolidTile(level: LevelDefinition, x: number, y: number) {
  if (x < 0 || y < 0 || x >= GRID_WIDTH || y >= GRID_HEIGHT) return true
  const tile = level.tiles[y][x]
  return tile === '#' || tile === 'T'
}
