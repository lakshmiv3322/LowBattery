import {
  GRID_HEIGHT,
  GRID_WIDTH,
  TILE_SIZE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  isSolidTile,
  tileCenter,
} from './levelSchema.ts'
import type { LevelDefinition, Moment, Patrol, PulseHazard, TilePoint } from './levelSchema.ts'
import type { HostAdaptation, HostTelemetry } from '../shared/aiHost.ts'

export type Vec = { x: number; y: number }
export type GameMode = 'daily' | 'overstimulated'
export const RUN_TWISTS = {
  'power-cut': { title: 'Power Cut', description: 'Dark except around you.', icon: '⚡' },
  photographer: { title: 'Photographer', description: 'One guest moves faster.', icon: '▣' },
  'gossip-aunty': { title: 'Gossip Aunty', description: 'Small-talk cones are wider.', icon: '◉' },
  'free-food': { title: 'Free Food', description: 'Genuine Moments earn extra Joy.', icon: '✦' },
} as const
export type RunTwist = keyof typeof RUN_TWISTS
export type GameStatus = 'playing' | 'escaped' | 'burned' | 'timed-out'
export type Person = Vec & {
  name: string
  facing: Vec
  targetIndex: number
  waypoints: Vec[]
  speed: number
  seesPlayer: boolean
  aiModified: boolean
}
export type Particle = Vec & {
  vx: number
  vy: number
  life: number
  color: string
  effect: 'dust' | 'sparkle'
}
export type GameState = {
  level: LevelDefinition
  mode: GameMode
  twist: RunTwist | null
  player: Vec
  battery: number
  score: number
  bankedScore: number
  elapsed: number
  timeLeft: number
  status: GameStatus
  joyMultiplier: number
  roomEnergy: number
  quietZone: string | null
  pitchActive: boolean
  inVision: boolean
  exitNearby: boolean
  exposureLoad: number
  safeStartRemaining: number
  slowMoRemaining: number
  nearMissTimer: number
  nearMissCount: number
  quietPulse: number
  stepDust: number
  npcs: Person[]
  moments: (Moment & { collected: boolean })[]
  particles: Particle[]
  interactRequested: boolean
  shake: number
  adaptation: HostAdaptation | null
  aiTraps: [number, number][]
  inAiTrap: boolean
  countersTriggered: boolean
  telemetry: HostTelemetry
  telemetryClock: number
  lastQuietZone: string | null
}
type Sound = {
  play(name: 'tap' | 'connect' | 'hurt' | 'end' | 'boundary'): void
}

export const ROUND_SECONDS = 60
const PLAYER_RADIUS = 10
const PLAYER_SPEED = 156
const CONE_RANGE = TILE_SIZE * 5
const BASE_CONE_HALF_ANGLE = Math.PI / 5.2
const DRAIN_PER_SECOND = 40
const SAFE_START_SECONDS = 1.5
const QUIET_RECHARGE_PER_SECOND = 13
const JOY_MULTIPLIERS = [1, 1.5, 2, 3]

function patrolPath(level: LevelDefinition, origin: TilePoint, checkpoints: TilePoint[]) {
  const route: Vec[] = []
  let current: [number, number] = [origin.x, origin.y]
  for (const checkpoint of [...checkpoints, checkpoints[0]]) {
    const target: [number, number] = [checkpoint.x, checkpoint.y]
    const queue: [number, number][] = [current]
    const parents = new Map<string, string | null>([[`${current[0]},${current[1]}`, null]])
    while (queue.length) {
      const [x, y] = queue.shift()!
      if (x === target[0] && y === target[1]) break
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx
        const ny = y + dy
        const key = `${nx},${ny}`
        if (isSolidTile(level, nx, ny) || parents.has(key)) continue
        parents.set(key, `${x},${y}`)
        queue.push([nx, ny])
      }
    }
    const targetKey = `${target[0]},${target[1]}`
    if (!parents.has(targetKey)) continue
    const segment: [number, number][] = []
    let key: string | null = targetKey
    while (key) {
      const [x, y] = key.split(',').map(Number)
      segment.push([x, y])
      key = parents.get(key) ?? null
    }
    for (const [x, y] of segment.reverse().slice(1)) route.push(tileCenter({ x, y }))
    current = target
  }
  return route
}

function patrolPerson(level: LevelDefinition, patrol: Patrol, id: number, adaptation: HostAdaptation | null): Person {
  const changedRoute = adaptation?.npcs.find((npc) => npc.id === id)
  const checkpoints = changedRoute
    ? changedRoute.waypoints.map(([x, y]) => ({ x, y }))
    : patrol.waypoints
  const waypoints = patrolPath(level, patrol.waypoints[0], checkpoints)
  const patrolWaypoints = waypoints.length ? waypoints : patrol.waypoints.map(tileCenter)
  return {
    x: tileCenter(patrol.waypoints[0]).x,
    y: tileCenter(patrol.waypoints[0]).y,
    name: patrol.name,
    facing: { x: 1, y: 0 },
    targetIndex: 0,
    waypoints: patrolWaypoints,
    speed: 48,
    seesPlayer: false,
    aiModified: Boolean(changedRoute),
  }
}

function createRunId() {
  return globalThis.crypto?.randomUUID?.() ?? `run-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function dailyTwistForDate(day: string): RunTwist {
  let hash = 2166136261
  for (const character of day) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  const twists = Object.keys(RUN_TWISTS) as RunTwist[]
  return twists[(hash >>> 0) % twists.length]
}

export function createInitialState(
  level: LevelDefinition,
  adaptation: HostAdaptation | null = null,
  runId = createRunId(),
  mode: GameMode = 'overstimulated',
  twist: RunTwist | null = null,
): GameState {
  const npcs = level.npcs.map((npc, id) => patrolPerson(level, npc, id, adaptation))
  if (twist === 'photographer' && npcs.length) npcs[0].speed *= 1.45
  return {
    level,
    mode,
    twist,
    player: tileCenter(level.spawn),
    battery: 100,
    score: 0,
    bankedScore: 0,
    elapsed: 0,
    timeLeft: ROUND_SECONDS,
    status: 'playing',
    joyMultiplier: 1,
    roomEnergy: 0,
    quietZone: null,
    pitchActive: false,
    inVision: false,
    exitNearby: false,
    exposureLoad: 0,
    safeStartRemaining: SAFE_START_SECONDS,
    slowMoRemaining: 0,
    nearMissTimer: 0,
    nearMissCount: 0,
    quietPulse: 0,
    stepDust: 0,
    npcs,
    moments: level.moments.map((moment) => ({ ...moment, collected: false })),
    particles: [],
    interactRequested: false,
    shake: 0,
    adaptation,
    aiTraps: adaptation?.traps ?? [],
    inAiTrap: false,
    countersTriggered: false,
    telemetry: {
      runId,
      levelId: level.id,
      mode,
      pathHeatmap: Array.from({ length: GRID_HEIGHT }, (_, y) =>
        Array.from({ length: GRID_WIDTH }, (_, x) => x === level.spawn.x && y === level.spawn.y ? 1 : 0)),
      favoriteQuietZone: null,
      firstMoveDirection: null,
      genuineMomentsOrder: [],
      burnedOutAt: null,
      previousCounterWorked: adaptation ? null : null,
      quietZoneVisits: {},
      counterTriggered: false,
      outcome: 'timed-out',
    },
    telemetryClock: 0,
    lastQuietZone: null,
  }
}

function circleHitsLevel(level: LevelDefinition, x: number, y: number) {
  const minX = Math.floor((x - PLAYER_RADIUS) / TILE_SIZE)
  const maxX = Math.floor((x + PLAYER_RADIUS) / TILE_SIZE)
  const minY = Math.floor((y - PLAYER_RADIUS) / TILE_SIZE)
  const maxY = Math.floor((y + PLAYER_RADIUS) / TILE_SIZE)
  for (let tileY = minY; tileY <= maxY; tileY++) {
    for (let tileX = minX; tileX <= maxX; tileX++) {
      if (!isSolidTile(level, tileX, tileY)) continue
      const nearestX = Math.max(tileX * TILE_SIZE, Math.min(x, (tileX + 1) * TILE_SIZE))
      const nearestY = Math.max(tileY * TILE_SIZE, Math.min(y, (tileY + 1) * TILE_SIZE))
      if ((x - nearestX) ** 2 + (y - nearestY) ** 2 < PLAYER_RADIUS ** 2) return true
    }
  }
  return false
}

function moveAxis(state: GameState, amount: number, axis: 'x' | 'y') {
  if (!amount) return
  const old = state.player[axis]
  const candidate = old + amount
  if (!circleHitsLevel(state.level, axis === 'x' ? candidate : state.player.x, axis === 'y' ? candidate : state.player.y)) {
    state.player[axis] = candidate
    return
  }

  let low = 0
  let high = 1
  for (let i = 0; i < 12; i++) {
    const fraction = (low + high) / 2
    const value = old + amount * fraction
    if (circleHitsLevel(state.level, axis === 'x' ? value : state.player.x, axis === 'y' ? value : state.player.y)) high = fraction
    else low = fraction
  }
  state.player[axis] = old + amount * low
}

function movePlayer(state: GameState, dt: number, keys: Set<string>) {
  let dx = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'))
  let dy = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'))
  const magnitude = Math.hypot(dx, dy)
  if (magnitude) {
    dx /= magnitude
    dy /= magnitude
  }
  const oldX = state.player.x
  const oldY = state.player.y
  moveAxis(state, dx * PLAYER_SPEED * dt, 'x')
  moveAxis(state, dy * PLAYER_SPEED * dt, 'y')
  const distance = Math.hypot(state.player.x - oldX, state.player.y - oldY)
  state.stepDust += distance
  while (state.stepDust >= 26) {
    state.stepDust -= 26
    state.particles.push({
      x: state.player.x,
      y: state.player.y + 12,
      vx: -dx * 10,
      vy: -dy * 10,
      life: 0.34,
      color: '#b5b1b1',
      effect: 'dust',
    })
  }
}

function updatePatrol(person: Person, dt: number, roomEnergy: number) {
  const target = person.waypoints[person.targetIndex]
  const dx = target.x - person.x
  const dy = target.y - person.y
  const distance = Math.hypot(dx, dy)
  const speed = person.speed * (1 + roomEnergy * 0.12)
  if (distance <= speed * dt) {
    person.x = target.x
    person.y = target.y
    person.targetIndex = (person.targetIndex + 1) % person.waypoints.length
  } else {
    person.facing = { x: dx / distance, y: dy / distance }
    person.x += person.facing.x * speed * dt
    person.y += person.facing.y * speed * dt
  }
}

function rayBlocked(level: LevelDefinition, from: Vec, to: Vec) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const steps = Math.ceil(distance / (TILE_SIZE / 5))
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    if (isSolidTile(level, Math.floor((from.x + (to.x - from.x) * t) / TILE_SIZE), Math.floor((from.y + (to.y - from.y) * t) / TILE_SIZE))) return true
  }
  return false
}

export function canSeePlayer(level: LevelDefinition, npc: Person, player: Vec, roomEnergy = 0, widerCone = false) {
  const dx = player.x - npc.x
  const dy = player.y - npc.y
  const distance = Math.hypot(dx, dy)
  if (distance > CONE_RANGE || distance === 0 || rayBlocked(level, npc, player)) return false
  const direction = Math.atan2(dy, dx)
  const facing = Math.atan2(npc.facing.y, npc.facing.x)
  const difference = Math.atan2(Math.sin(direction - facing), Math.cos(direction - facing))
  const halfAngle = BASE_CONE_HALF_ANGLE + roomEnergy * 0.035 + (widerCone ? 0.18 : 0)
  return Math.abs(difference) <= halfAngle
}

function insideRect(point: TilePoint, rect: { x: number; y: number; w: number; h: number }) {
  return point.x >= rect.x && point.x < rect.x + rect.w && point.y >= rect.y && point.y < rect.y + rect.h
}

function currentQuietZone(state: GameState) {
  const tile = { x: Math.floor(state.player.x / TILE_SIZE), y: Math.floor(state.player.y / TILE_SIZE) }
  return state.level.quietZones.find((zone) => insideRect(tile, zone))?.name ?? null
}

function hazardIsActive(hazard: PulseHazard, elapsed: number) {
  const cycleTime = (elapsed + hazard.offset) % hazard.period
  return cycleTime < hazard.activeFor
}

function addBurst(state: GameState, position: Vec, color: string) {
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2
    const speed = 32 + (i % 4) * 13
    state.particles.push({
      x: position.x,
      y: position.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.9,
      color,
      effect: 'sparkle',
    })
  }
}

function collectMoments(state: GameState, sound: Sound) {
  let collectedCount = state.moments.filter((moment) => moment.collected).length
  for (const moment of state.moments) {
    if (moment.collected) continue
    const position = tileCenter(moment)
    if (Math.hypot(position.x - state.player.x, position.y - state.player.y) > 20) continue
    moment.collected = true
    state.telemetry.genuineMomentsOrder.push(moment.id)
    collectedCount++
    state.joyMultiplier = JOY_MULTIPLIERS[Math.min(collectedCount, JOY_MULTIPLIERS.length - 1)]
    state.roomEnergy = Math.min(3, collectedCount)
    const reward = moment.points * state.joyMultiplier * (state.twist === 'free-food' ? 1.5 : 1)
    state.score += Math.round(reward)
    state.battery = Math.min(100, state.battery + (moment.kind === 'memory' ? 18 : 8))
    addBurst(state, position, moment.kind === 'memory' ? '#ffd48a' : '#ffe2a8')
    sound.play('connect')
  }
}

function updateTelemetry(state: GameState, dt: number, keys: Set<string>) {
  if (!state.telemetry.firstMoveDirection) {
    const dx = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'))
    const dy = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'))
    const directions: Record<string, string> = {
      '0,-1': 'up',
      '0,1': 'down',
      '-1,0': 'left',
      '1,0': 'right',
      '-1,-1': 'up-left',
      '1,-1': 'up-right',
      '-1,1': 'down-left',
      '1,1': 'down-right',
    }
    if (dx || dy) state.telemetry.firstMoveDirection = directions[`${dx},${dy}`]
  }
  state.telemetryClock += dt
  if (state.telemetryClock >= 0.2) {
    state.telemetryClock %= 0.2
    const { x, y } = tileAt(state.player)
    state.telemetry.pathHeatmap[y][x] = Math.min(100000, state.telemetry.pathHeatmap[y][x] + 1)
  }
  if (state.quietZone && state.quietZone !== state.lastQuietZone) {
    state.telemetry.quietZoneVisits[state.quietZone] = (state.telemetry.quietZoneVisits[state.quietZone] ?? 0) + 1
  }
  state.lastQuietZone = state.quietZone
  state.telemetry.favoriteQuietZone = Object.entries(state.telemetry.quietZoneVisits)
    .sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

function tryQuietExit(state: GameState, sound: Sound) {
  if (!state.interactRequested) return false
  const exit = tileCenter(state.level.exit)
  if (Math.hypot(exit.x - state.player.x, exit.y - state.player.y) <= TILE_SIZE * 0.82) {
    state.bankedScore = state.score + Math.round(state.battery * 5)
    sound.play('end')
    state.interactRequested = false
    return true
  } else {
    sound.play('tap')
  }
  state.interactRequested = false
  return false
}

function boundaryHeld(state: GameState, sound: Sound) {
  state.nearMissCount++
  state.slowMoRemaining = 0.25
  state.nearMissTimer = 1.25
  state.score += 250
  state.shake = Math.max(state.shake, 3)
  addBurst(state, state.player, '#a5ffcf')
  sound.play('boundary')
}

export function stepGame(state: GameState, dt: number, keys: Set<string>, sound: Sound) {
  if (state.status !== 'playing') return
  const realDt = Math.max(0, Math.min(dt, 0.05))
  const safeStartAtFrame = state.safeStartRemaining
  const safeStartAfterFrame = Math.max(0, state.safeStartRemaining - realDt)
  state.safeStartRemaining = safeStartAfterFrame < 1e-9 ? 0 : safeStartAfterFrame
  const slowScale = state.slowMoRemaining > 0 ? 0.25 : 1
  const frameTime = realDt * slowScale
  state.slowMoRemaining = Math.max(0, state.slowMoRemaining - realDt)
  state.nearMissTimer = Math.max(0, state.nearMissTimer - realDt)
  state.elapsed += frameTime
  state.timeLeft = Math.max(0, state.timeLeft - frameTime)
  state.score += 12 * state.joyMultiplier * frameTime

  movePlayer(state, frameTime, keys)
  for (const npc of state.npcs) updatePatrol(npc, frameTime, state.roomEnergy)

  const wasExposed = state.inVision || state.pitchActive || state.inAiTrap
  state.quietZone = currentQuietZone(state)
  const widerCone = state.twist === 'gossip-aunty'
  state.inVision = !state.quietZone && state.npcs.some((npc) => canSeePlayer(state.level, npc, state.player, state.roomEnergy, widerCone))
  for (const npc of state.npcs) npc.seesPlayer = state.inVision && canSeePlayer(state.level, npc, state.player, state.roomEnergy, widerCone)
  const tile = { x: Math.floor(state.player.x / TILE_SIZE), y: Math.floor(state.player.y / TILE_SIZE) }
  state.pitchActive = state.level.hazards.some((hazard) => hazardIsActive(hazard, state.elapsed) && insideRect(tile, hazard))
  state.inAiTrap = state.aiTraps.some(([x, y]) => x === tile.x && y === tile.y)
  const isExposed = !state.quietZone && (state.inVision || state.pitchActive || state.inAiTrap)
  state.countersTriggered ||= state.inAiTrap || state.npcs.some((npc) => npc.aiModified && npc.seesPlayer)
  state.telemetry.counterTriggered = state.countersTriggered
  updateTelemetry(state, realDt, keys)

  if (state.quietZone) {
    state.battery = Math.min(100, state.battery + QUIET_RECHARGE_PER_SECOND * frameTime)
    state.quietPulse += frameTime
  }
  const nonConeExposure = !state.quietZone && (state.pitchActive || state.inAiTrap)
  const unprotectedConeTime = realDt - safeStartAtFrame
  const coneExposureTime = !state.quietZone && state.inVision && unprotectedConeTime > 1e-9
    ? unprotectedConeTime
    : 0
  const drainTime = nonConeExposure
    ? frameTime
    : realDt > 0 ? frameTime * (coneExposureTime / realDt) : 0
  if (drainTime > 0) {
    const drain = DRAIN_PER_SECOND * drainTime
    state.exposureLoad += drain
    state.battery = Math.max(0, state.battery - drain)
  }
  if (wasExposed && !isExposed) {
    if (state.exposureLoad >= 30 && state.battery > 0) boundaryHeld(state, sound)
    state.exposureLoad = 0
  } else if (!isExposed) {
    state.exposureLoad = 0
  }

  state.shake = state.battery < 25
    ? Math.max(state.shake * 0.82, (25 - state.battery) * 0.22)
    : state.shake * 0.82

  collectMoments(state, sound)
  state.exitNearby = Math.hypot(tileCenter(state.level.exit).x - state.player.x, tileCenter(state.level.exit).y - state.player.y) <= TILE_SIZE * 0.82
  const escaped = tryQuietExit(state, sound)

  for (const particle of state.particles) {
    particle.x += particle.vx * frameTime
    particle.y += particle.vy * frameTime
    particle.life -= frameTime
  }
  state.particles = state.particles.filter((particle) => particle.life > 0)

  if (escaped) {
    state.status = 'escaped'
    state.telemetry.outcome = 'escaped'
    state.telemetry.previousCounterWorked = state.adaptation ? state.countersTriggered : null
  } else if (state.battery <= 0) {
    state.battery = 0
    state.status = 'burned'
    state.telemetry.burnedOutAt = [tile.x, tile.y]
    state.telemetry.outcome = 'burned'
    state.telemetry.previousCounterWorked = state.adaptation ? state.countersTriggered : null
    sound.play('hurt')
  } else if (state.timeLeft <= 0.000001 && state.status === 'playing') {
    state.timeLeft = 0
    state.status = 'timed-out'
    state.telemetry.outcome = 'timed-out'
    state.telemetry.previousCounterWorked = state.adaptation ? state.countersTriggered : null
  }
}

export function isHazardActive(hazard: PulseHazard, elapsed: number) {
  return hazardIsActive(hazard, elapsed)
}

export function tileAt(point: Vec) {
  return {
    x: Math.max(0, Math.min(GRID_WIDTH - 1, Math.floor(point.x / TILE_SIZE))),
    y: Math.max(0, Math.min(GRID_HEIGHT - 1, Math.floor(point.y / TILE_SIZE))),
  }
}

export function exitDistanceInSteps(state: GameState) {
  const playerTile = tileAt(state.player)
  return Math.abs(state.level.exit.x - playerTile.x) + Math.abs(state.level.exit.y - playerTile.y)
}

export const worldSize = { width: WORLD_WIDTH, height: WORLD_HEIGHT }
