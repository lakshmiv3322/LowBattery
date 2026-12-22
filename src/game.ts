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

export type Vec = { x: number; y: number }
export type GameStatus = 'playing' | 'escaped' | 'burned' | 'timed-out'
export type Person = Vec & {
  name: string
  facing: Vec
  targetIndex: number
  waypoints: Vec[]
  speed: number
  seesPlayer: boolean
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
}
type Sound = {
  play(name: 'tap' | 'connect' | 'hurt' | 'end' | 'boundary'): void
}

export const ROUND_SECONDS = 60
const PLAYER_RADIUS = 10
const PLAYER_SPEED = 156
const CONE_RANGE = TILE_SIZE * 5
const BASE_CONE_HALF_ANGLE = Math.PI / 5.2
const DRAIN_PER_SECOND = 100 / 0.45
const QUIET_RECHARGE_PER_SECOND = 13
const JOY_MULTIPLIERS = [1, 1.5, 2, 3]

function patrolPerson(patrol: Patrol): Person {
  const waypoints = patrol.waypoints.map(tileCenter)
  const first = waypoints[0]
  return {
    x: first.x,
    y: first.y,
    name: patrol.name,
    facing: { x: 1, y: 0 },
    targetIndex: 1 % waypoints.length,
    waypoints,
    speed: 48,
    seesPlayer: false,
  }
}

export function createInitialState(level: LevelDefinition): GameState {
  return {
    level,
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
    slowMoRemaining: 0,
    nearMissTimer: 0,
    nearMissCount: 0,
    quietPulse: 0,
    stepDust: 0,
    npcs: level.npcs.map(patrolPerson),
    moments: level.moments.map((moment) => ({ ...moment, collected: false })),
    particles: [],
    interactRequested: false,
    shake: 0,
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

export function canSeePlayer(level: LevelDefinition, npc: Person, player: Vec, roomEnergy = 0) {
  const dx = player.x - npc.x
  const dy = player.y - npc.y
  const distance = Math.hypot(dx, dy)
  if (distance > CONE_RANGE || distance === 0 || rayBlocked(level, npc, player)) return false
  const direction = Math.atan2(dy, dx)
  const facing = Math.atan2(npc.facing.y, npc.facing.x)
  const difference = Math.atan2(Math.sin(direction - facing), Math.cos(direction - facing))
  const halfAngle = BASE_CONE_HALF_ANGLE + roomEnergy * 0.035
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
    collectedCount++
    state.joyMultiplier = JOY_MULTIPLIERS[Math.min(collectedCount, JOY_MULTIPLIERS.length - 1)]
    state.roomEnergy = Math.min(3, collectedCount)
    state.score += Math.round(moment.points * state.joyMultiplier)
    state.battery = Math.min(100, state.battery + (moment.kind === 'memory' ? 18 : 8))
    addBurst(state, position, moment.kind === 'memory' ? '#ffd48a' : '#ffe2a8')
    sound.play('connect')
  }
}

function tryQuietExit(state: GameState, sound: Sound) {
  if (!state.interactRequested) return
  const exit = tileCenter(state.level.exit)
  if (Math.hypot(exit.x - state.player.x, exit.y - state.player.y) <= TILE_SIZE * 0.82) {
    state.status = 'escaped'
    state.bankedScore = state.score + Math.round(state.battery * 5)
    sound.play('end')
  } else {
    sound.play('tap')
  }
  state.interactRequested = false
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
  const slowScale = state.slowMoRemaining > 0 ? 0.25 : 1
  const frameTime = realDt * slowScale
  state.slowMoRemaining = Math.max(0, state.slowMoRemaining - realDt)
  state.nearMissTimer = Math.max(0, state.nearMissTimer - realDt)
  state.elapsed += frameTime
  state.timeLeft = Math.max(0, state.timeLeft - frameTime)
  state.score += 12 * state.joyMultiplier * frameTime

  movePlayer(state, frameTime, keys)
  for (const npc of state.npcs) updatePatrol(npc, frameTime, state.roomEnergy)

  const wasExposed = state.inVision || state.pitchActive
  state.quietZone = currentQuietZone(state)
  state.inVision = !state.quietZone && state.npcs.some((npc) => canSeePlayer(state.level, npc, state.player, state.roomEnergy))
  for (const npc of state.npcs) npc.seesPlayer = state.inVision && canSeePlayer(state.level, npc, state.player, state.roomEnergy)
  const tile = { x: Math.floor(state.player.x / TILE_SIZE), y: Math.floor(state.player.y / TILE_SIZE) }
  state.pitchActive = state.level.hazards.some((hazard) => hazardIsActive(hazard, state.elapsed) && insideRect(tile, hazard))
  const isExposed = !state.quietZone && (state.inVision || state.pitchActive)

  if (state.quietZone) {
    state.battery = Math.min(100, state.battery + QUIET_RECHARGE_PER_SECOND * frameTime)
    state.quietPulse += frameTime
  }
  if (isExposed) {
    const drain = DRAIN_PER_SECOND * frameTime
    state.exposureLoad += drain
    state.battery = Math.max(0, state.battery - drain)
  }
  if (wasExposed && !isExposed) {
    if (state.exposureLoad >= 75 && state.battery > 0) boundaryHeld(state, sound)
    state.exposureLoad = 0
  } else if (!isExposed) {
    state.exposureLoad = 0
  }

  state.shake = state.battery < 25
    ? Math.max(state.shake * 0.82, (25 - state.battery) * 0.22)
    : state.shake * 0.82

  collectMoments(state, sound)
  state.exitNearby = Math.hypot(tileCenter(state.level.exit).x - state.player.x, tileCenter(state.level.exit).y - state.player.y) <= TILE_SIZE * 0.82
  tryQuietExit(state, sound)

  for (const particle of state.particles) {
    particle.x += particle.vx * frameTime
    particle.y += particle.vy * frameTime
    particle.life -= frameTime
  }
  state.particles = state.particles.filter((particle) => particle.life > 0)

  if (state.battery <= 0) {
    state.battery = 0
    state.status = 'burned'
    sound.play('hurt')
  } else if (state.timeLeft <= 0.000001 && state.status === 'playing') {
    state.timeLeft = 0
    state.status = 'timed-out'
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
