import assert from 'node:assert/strict'
import test from 'node:test'
import { canSeePlayer, createInitialState, isHazardActive, stepGame } from '../src/game.ts'
import { GRID_HEIGHT, GRID_WIDTH, TILE_SIZE, levels } from '../src/levelSchema.ts'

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
