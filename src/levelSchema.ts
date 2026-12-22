import weddingJson from './levels/family-wedding.json' with { type: 'json' }
import mixerJson from './levels/tech-networking-mixer.json' with { type: 'json' }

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

export const levels: LevelDefinition[] = [parseLevel(weddingJson), parseLevel(mixerJson)]
levels.forEach(assertLevel)

export function tileCenter(point: TilePoint) {
  return { x: (point.x + 0.5) * TILE_SIZE, y: (point.y + 0.5) * TILE_SIZE }
}

export function isSolidTile(level: LevelDefinition, x: number, y: number) {
  if (x < 0 || y < 0 || x >= GRID_WIDTH || y >= GRID_HEIGHT) return true
  const tile = level.tiles[y][x]
  return tile === '#' || tile === 'T'
}
