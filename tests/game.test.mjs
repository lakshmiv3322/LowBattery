import assert from 'node:assert/strict'
import test from 'node:test'
import { canSeePlayer, createInitialState, exitDistanceInSteps, isHazardActive, stepGame } from '../src/game.ts'
import { GRID_HEIGHT, GRID_WIDTH, TILE_SIZE, levels } from '../src/levelSchema.ts'
import { getBestScore, saveBestScore } from '../src/scores.ts'

const silentSound = { play() {} }

test('both handcrafted levels share the 20x14 schema and have connected routes', () => {
  for (const level of levels) {
    assert.equal(level.tiles.length, GRID_HEIGHT)
    assert.ok(level.tiles.every((row) => row.length === GRID_WIDTH))
    assert.equal(level.npcs.length, 3)
    assert.equal(level.moments.filter((moment) => moment.kind === 'memory').length, 1)

    const destinations = [...level.moments, level.exit, ...level.quietZones.map((zone) => ({ x: zone.x, y: zone.y }))]
    const open = (x, y) => x >= 0 && y >= 0 && x < GRID_WIDTH && y < GRID_HEIGHT && level.tiles[y][x] !== '#' && level.tiles[y][x] !== 'T'
    const visited = new Set([`${level.spawn.x},${level.spawn.y}`])
    const queue = [level.spawn]
    while (queue.length) {
      const current = queue.shift()
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const next = { x: current.x + dx, y: current.y + dy }
        const key = `${next.x},${next.y}`
        if (open(next.x, next.y) && !visited.has(key)) {
          visited.add(key)
          queue.push(next)
        }
      }
    }
    for (const target of destinations) assert.ok(visited.has(`${target.x},${target.y}`), `${level.id} cannot reach ${target.x},${target.y}`)
  }
})

test('small-talk vision is blocked by a wall', () => {
  const level = levels[0]
  const npc = { x: 2.5 * TILE_SIZE, y: 2.5 * TILE_SIZE, facing: { x: 1, y: 0 } }
  const player = { x: 6.5 * TILE_SIZE, y: 2.5 * TILE_SIZE }
  assert.equal(canSeePlayer(level, npc, player), true)
  const blockedTiles = level.tiles.slice()
  blockedTiles[2] = `${blockedTiles[2].slice(0, 4)}#${blockedTiles[2].slice(5)}`
  assert.equal(canSeePlayer({ ...level, tiles: blockedTiles }, npc, player), false)
})

test('tile collisions allow movement to slide along walls', () => {
  const state = createInitialState(levels[0])
  state.player = { x: 2.5 * TILE_SIZE, y: 3.5 * TILE_SIZE }
  for (let i = 0; i < 10; i++) stepGame(state, 0.05, new Set(['d']), silentSound)
  assert.ok(state.player.x < 3 * TILE_SIZE)
  const stoppedX = state.player.x
  stepGame(state, 0.05, new Set(['d', 's']), silentSound)
  assert.ok(Math.abs(state.player.x - stoppedX) < 1)
  assert.ok(state.player.y > 3.5 * TILE_SIZE)
})

test('quiet zones conceal and recharge while one exposed cone empties the battery in about 0.45s', () => {
  const quietState = createInitialState(levels[0])
  quietState.player = { x: 16.5 * TILE_SIZE, y: 1.5 * TILE_SIZE }
  quietState.battery = 40
  for (let i = 0; i < 20; i++) stepGame(quietState, 0.05, new Set(), silentSound)
  assert.equal(quietState.inVision, false)
  assert.ok(quietState.battery > 52)

  const exposed = createInitialState(levels[0])
  exposed.player = { x: 10 * TILE_SIZE, y: 10.5 * TILE_SIZE }
  exposed.npcs[0] = {
    ...exposed.npcs[0],
    x: 8 * TILE_SIZE,
    y: 10.5 * TILE_SIZE,
    facing: { x: 1, y: 0 },
    waypoints: [{ x: 8 * TILE_SIZE, y: 10.5 * TILE_SIZE }],
    targetIndex: 0,
  }
  for (let i = 0; i < 9; i++) stepGame(exposed, 0.05, new Set(), silentSound)
  assert.equal(exposed.status, 'burned')
  assert.equal(exposed.battery, 0)
})

test('networking mixer pitch-circle zones pulse off and on', () => {
  const hazard = levels[1].hazards[0]
  assert.equal(isHazardActive(hazard, 0), true)
  assert.equal(isHazardActive(hazard, 2.5), false)
  assert.equal(isHazardActive(hazard, 3.8), true)
})

test('Genuine Moments raise Joy tiers and Room Energy while multiplying points', () => {
  const state = createInitialState(levels[0])
  const multiplierSteps = [1.5, 2, 3, 3]
  for (let i = 0; i < state.moments.length; i++) {
    const moment = state.moments[i]
    state.player = { x: (moment.x + 0.5) * TILE_SIZE, y: (moment.y + 0.5) * TILE_SIZE }
    const scoreBefore = state.score
    stepGame(state, 0.01, new Set(), silentSound)
    assert.equal(state.joyMultiplier, multiplierSteps[i])
    assert.equal(state.roomEnergy, Math.min(i + 1, 3))
    assert.ok(state.score > scoreBefore)
  }
})

test('Room Energy widens small-talk cones and movement kicks up dust', () => {
  const npc = {
    x: 100,
    y: 5.5 * TILE_SIZE,
    facing: { x: 1, y: 0 },
  }
  const player = {
    x: 100 + Math.cos(0.65) * 100,
    y: 5.5 * TILE_SIZE + Math.sin(0.65) * 100,
  }
  assert.equal(canSeePlayer(levels[0], npc, player, 0), false)
  assert.equal(canSeePlayer(levels[0], npc, player, 3), true)

  const state = createInitialState(levels[0])
  state.player = { x: 8.5 * TILE_SIZE, y: 8.5 * TILE_SIZE }
  for (let i = 0; i < 5; i++) stepGame(state, 0.05, new Set(['d']), silentSound)
  assert.ok(state.particles.some((particle) => particle.effect === 'dust'))
})

test('slipping out of a severe exposure triggers a quarter-second boundary pulse', () => {
  const state = createInitialState(levels[0])
  state.player = { x: 16.5 * TILE_SIZE, y: 1.5 * TILE_SIZE }
  state.battery = 20
  state.exposureLoad = 80
  state.inVision = true
  for (const npc of state.npcs) {
    npc.x = -1000
    npc.y = -1000
    npc.waypoints = [{ x: -1000, y: -1000 }]
    npc.targetIndex = 0
  }
  const scoreBefore = state.score
  stepGame(state, 0.016, new Set(), silentSound)
  assert.equal(state.nearMissCount, 1)
  assert.equal(state.slowMoRemaining, 0.25)
  assert.ok(state.score >= scoreBefore + 250)
  assert.equal(state.quietZone, 'BALCONY')
})

test('the 60-second round ends and burnout distance reports grid steps', () => {
  const state = createInitialState(levels[0])
  for (const npc of state.npcs) {
    npc.x = -1000
    npc.y = -1000
    npc.waypoints = [{ x: -1000, y: -1000 }]
    npc.targetIndex = 0
  }
  for (let i = 0; i < 1200 && state.status === 'playing'; i++) stepGame(state, 0.05, new Set(), silentSound)
  assert.equal(state.status, 'timed-out')
  state.player = { x: (levels[0].exit.x + 0.5) * TILE_SIZE, y: (levels[0].exit.y - 2 + 0.5) * TILE_SIZE }
  assert.equal(exitDistanceInSteps(state), 2)
})

test('best scores persist independently per place and reject non-best runs', () => {
  const values = new Map()
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
  assert.equal(getBestScore('family-wedding'), 0)
  assert.equal(saveBestScore('family-wedding', 1200), true)
  assert.equal(saveBestScore('family-wedding', 900), false)
  assert.equal(saveBestScore('tech-networking-mixer', 700), true)
  assert.equal(getBestScore('family-wedding'), 1200)
  assert.equal(getBestScore('tech-networking-mixer'), 700)
  delete globalThis.localStorage
})

test('moments are collected and interacting at the Quiet Exit banks score', () => {
  const state = createInitialState(levels[0])
  state.player = { x: 7.5 * TILE_SIZE, y: 2.5 * TILE_SIZE }
  stepGame(state, 0.016, new Set(), silentSound)
  assert.equal(state.moments.find((moment) => moment.id === 'real-friend-chat')?.collected, true)
  assert.ok(state.score > 0)

  state.player = { x: 1.5 * TILE_SIZE, y: 12.5 * TILE_SIZE }
  state.interactRequested = true
  stepGame(state, 0.016, new Set(), silentSound)
  assert.equal(state.status, 'escaped')
  assert.ok(state.bankedScore >= state.score)
})
