import assert from 'node:assert/strict'
import test from 'node:test'
import { canSeePlayer, createInitialState, dailyTwistForDate, exitDistanceInSteps, isHazardActive, RUN_TWISTS, stepGame } from '../src/game.ts'
import { createDailyLevel, getIstDateString, GRID_HEIGHT, GRID_WIDTH, TILE_SIZE, levels } from '../src/levelSchema.ts'
import { escapeStars, getBestScore, getBestStars, getDailyStreak, recordDailyWin, saveBestScore, saveBestStars } from '../src/scores.ts'
import { fallbackHostSuggestion, validateHostSuggestion, validateHostTelemetry } from '../shared/aiHost.ts'
import hostHandler from '../api/host.ts'
import scoreHandler from '../api/score.ts'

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

test('AI Host Mode is the game-state default', () => {
  assert.equal(createInitialState(levels[0]).mode, 'overstimulated')
})

test('daily twists are date-seeded and twists leave validated level geometry untouched', () => {
  assert.equal(dailyTwistForDate('2026-12-22'), dailyTwistForDate('2026-12-22'))
  assert.ok(Object.hasOwn(RUN_TWISTS, dailyTwistForDate('2026-12-22')))

  const normal = createInitialState(levels[0])
  const photographer = createInitialState(levels[0], null, undefined, 'overstimulated', 'photographer')
  assert.equal(photographer.npcs[0].speed, normal.npcs[0].speed * 1.45)
  assert.deepEqual(photographer.level.tiles, levels[0].tiles)
  assert.equal(photographer.twist, 'photographer')
})

test('Daily Gathering is deterministic per IST date and its moments, quiet zones, and exit remain reachable', () => {
  const first = createDailyLevel('2025-01-01')
  const repeat = createDailyLevel('2025-01-01')
  const next = createDailyLevel('2025-01-02')
  assert.deepEqual(first, repeat)
  assert.notDeepEqual(first, next)
  assert.equal(first.tiles.length, GRID_HEIGHT)
  assert.ok(first.tiles.every((row) => row.length === GRID_WIDTH))

  const visited = new Set([`${first.spawn.x},${first.spawn.y}`])
  const queue = [first.spawn]
  while (queue.length) {
    const current = queue.shift()
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = current.x + dx
      const y = current.y + dy
      const key = `${x},${y}`
      if (x >= 0 && y >= 0 && x < GRID_WIDTH && y < GRID_HEIGHT
        && first.tiles[y][x] !== '#' && first.tiles[y][x] !== 'T' && !visited.has(key)) {
        visited.add(key)
        queue.push({ x, y })
      }
    }
  }
  for (const point of [...first.moments, first.exit, ...first.quietZones]) {
    assert.ok(visited.has(`${point.x},${point.y}`))
  }
})

test('IST date formatting is stable around UTC midnight', () => {
  assert.equal(getIstDateString(new Date('2025-02-01T20:00:00.000Z')), '2025-02-02')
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

test('quiet zones conceal and recharge while cones drain 40 battery per second', () => {
  const quietState = createInitialState(levels[0])
  quietState.player = { x: 16.5 * TILE_SIZE, y: 1.5 * TILE_SIZE }
  quietState.battery = 40
  for (let i = 0; i < 20; i++) stepGame(quietState, 0.05, new Set(), silentSound)
  assert.equal(quietState.inVision, false)
  assert.ok(quietState.battery > 52)

  const exposed = createInitialState(levels[0])
  exposed.player = { x: 10 * TILE_SIZE, y: 10.5 * TILE_SIZE }
  exposed.safeStartRemaining = 0
  exposed.npcs[0] = {
    ...exposed.npcs[0],
    x: 8 * TILE_SIZE,
    y: 10.5 * TILE_SIZE,
    facing: { x: 1, y: 0 },
    waypoints: [{ x: 8 * TILE_SIZE, y: 10.5 * TILE_SIZE }],
    targetIndex: 0,
  }
  for (let i = 0; i < 9; i++) stepGame(exposed, 0.05, new Set(), silentSound)
  assert.equal(exposed.status, 'playing')
  assert.ok(Math.abs(exposed.battery - 82) < 0.001)
  for (let i = 0; i < 41; i++) stepGame(exposed, 0.05, new Set(), silentSound)
  assert.equal(exposed.status, 'burned')
  assert.equal(exposed.battery, 0)
})

test('small-talk cones cannot drain during the 1.5-second safe start', () => {
  const state = createInitialState(levels[0])
  state.player = { x: 10 * TILE_SIZE, y: 10.5 * TILE_SIZE }
  state.npcs[0] = {
    ...state.npcs[0],
    x: 8 * TILE_SIZE,
    y: 10.5 * TILE_SIZE,
    facing: { x: 1, y: 0 },
    waypoints: [{ x: 8 * TILE_SIZE, y: 10.5 * TILE_SIZE }],
    targetIndex: 0,
  }
  for (let i = 0; i < 30; i++) stepGame(state, 0.05, new Set(), silentSound)
  assert.equal(state.inVision, true)
  assert.equal(state.safeStartRemaining, 0)
  assert.equal(state.battery, 100)
  stepGame(state, 0.05, new Set(), silentSound)
  assert.equal(state.battery, 98)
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
  assert.equal(canSeePlayer(levels[0], npc, player, 0, true), true)

  const state = createInitialState(levels[0])
  state.player = { x: 8.5 * TILE_SIZE, y: 8.5 * TILE_SIZE }
  for (let i = 0; i < 5; i++) stepGame(state, 0.05, new Set(['d']), silentSound)
  assert.ok(state.particles.some((particle) => particle.effect === 'dust'))
})

test('Free Food grants extra reward points when collecting a Genuine Moment', () => {
  const regular = createInitialState(levels[0])
  const freeFood = createInitialState(levels[0], null, undefined, 'overstimulated', 'free-food')
  for (const state of [regular, freeFood]) {
    const moment = state.moments[0]
    state.player = { x: (moment.x + .5) * TILE_SIZE, y: (moment.y + .5) * TILE_SIZE }
    stepGame(state, .01, new Set(), silentSound)
  }
  assert.ok(freeFood.score > regular.score)
  assert.equal(freeFood.moments[0].collected, true)
})

test('slipping out of a severe exposure triggers a quarter-second boundary pulse', () => {
  const state = createInitialState(levels[0])
  state.player = { x: 16.5 * TILE_SIZE, y: 1.5 * TILE_SIZE }
  state.battery = 20
  state.exposureLoad = 30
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

test('best stars persist per place and Daily wins track consecutive IST dates', () => {
  const values = new Map()
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  }
  try {
    assert.equal(getBestStars('family-wedding'), 0)
    assert.equal(saveBestStars('family-wedding', 2), true)
    assert.equal(saveBestStars('family-wedding', 1), false)
    assert.equal(saveBestStars('family-wedding', 3), true)
    assert.equal(getBestStars('family-wedding'), 3)
    assert.equal(escapeStars(1, 4, 20), 1)
    assert.equal(escapeStars(2, 4, 20), 2)
    assert.equal(escapeStars(4, 4, 25), 3)

    assert.equal(recordDailyWin('2025-01-01'), 1)
    assert.equal(recordDailyWin('2025-01-01'), 1)
    assert.equal(getDailyStreak('2025-01-02'), 1)
    assert.equal(recordDailyWin('2025-01-02'), 2)
    assert.equal(getDailyStreak('2025-01-04'), 0)
    assert.equal(recordDailyWin('2025-01-04'), 1)
  } finally {
    delete globalThis.localStorage
  }
})

test('AI Host validates strict telemetry and reachable adaptations with hot-tile coverage', () => {
  const level = levels[0]
  const heatmap = Array.from({ length: GRID_HEIGHT }, () => Array(GRID_WIDTH).fill(0))
  heatmap[5][3] = 9
  const suggestion = {
    habit: 'You loop back through the buffet.',
    counter: 'A relative pauses by that aisle.',
    taunt: 'We saved you a spot.',
    npcs: [{ id: 0, waypoints: [[3, 5], [2, 5]] }],
    traps: [[3, 5]],
  }
  assert.equal(validateHostSuggestion(level, suggestion, heatmap).ok, true)
  assert.equal(validateHostSuggestion(level, { ...suggestion, traps: [[3, 5], [4, 5], [5, 5], [6, 5], [7, 5]] }, heatmap).ok, false)
  assert.equal(validateHostSuggestion(level, { ...suggestion, traps: [[3, 3]] }, heatmap).ok, false)
  assert.equal(validateHostSuggestion(level, { ...suggestion, npcs: [{ id: 0, waypoints: [[3, 5], [3, 3]] }], traps: [] }, heatmap).ok, false)

  const fallback = fallbackHostSuggestion(level, heatmap)
  assert.equal(validateHostSuggestion(level, fallback, heatmap).ok, true)
  const spawnHeatmap = Array.from({ length: GRID_HEIGHT }, () => Array(GRID_WIDTH).fill(0))
  spawnHeatmap[level.spawn.y][level.spawn.x] = 12
  const protectedTileFallback = fallbackHostSuggestion(level, spawnHeatmap)
  assert.equal(validateHostSuggestion(level, protectedTileFallback, spawnHeatmap).ok, true)

  const telemetry = {
    runId: 'run-test-1234',
    levelId: level.id,
    mode: 'overstimulated',
    pathHeatmap: heatmap,
    favoriteQuietZone: null,
    firstMoveDirection: 'left',
    genuineMomentsOrder: ['good-food'],
    burnedOutAt: null,
    previousCounterWorked: null,
    quietZoneVisits: {},
    counterTriggered: false,
    outcome: 'escaped',
  }
  assert.ok(validateHostTelemetry(telemetry, level))
  assert.equal(validateHostTelemetry({ ...telemetry, pathHeatmap: [[1]] }, level), null)
  assert.equal(validateHostTelemetry({ ...telemetry, favoriteQuietZone: 'VIP lounge' }, level), null)
})

test('run telemetry captures movement, quiet-zone preference, collectible order, and trap result', () => {
  const adaptation = {
    runId: 'previous-run',
    status: 'FALLBACK',
    habit: 'You loop back.',
    counter: 'Try a different route.',
    taunt: 'We saved you a spot.',
    npcs: [],
    traps: [[14, 3]],
    line: 'The room remembers.',
    lastCounterResult: 'Last counter missed.',
  }
  const state = createInitialState(levels[0], adaptation, 'telemetry-run-id')
  assert.equal(state.telemetry.pathHeatmap[12][17], 1)
  state.player = { x: 16.5 * TILE_SIZE, y: 1.5 * TILE_SIZE }
  stepGame(state, 0.2, new Set(['a']), silentSound)
  assert.equal(state.telemetry.firstMoveDirection, 'left')
  assert.equal(state.telemetry.favoriteQuietZone, 'BALCONY')
  assert.equal(state.telemetry.counterTriggered, false)
  state.player = { x: 14.5 * TILE_SIZE, y: 3.5 * TILE_SIZE }
  stepGame(state, 0.016, new Set(), silentSound)
  assert.equal(state.telemetry.counterTriggered, true)
  assert.equal(state.inAiTrap, true)
  state.player = { x: 7.5 * TILE_SIZE, y: 2.5 * TILE_SIZE }
  stepGame(state, 0.016, new Set(), silentSound)
  assert.deepEqual(state.telemetry.genuineMomentsOrder, ['real-friend-chat'])
})

test('AI Host API returns a validated rule fallback without provider credentials', async () => {
  const saved = ['GEMINI_API_KEY', 'GROQ_API_KEY'].map((key) => process.env[key])
  delete process.env.GEMINI_API_KEY
  delete process.env.GROQ_API_KEY
  const level = levels[0]
  const heatmap = Array.from({ length: GRID_HEIGHT }, () => Array(GRID_WIDTH).fill(0))
  heatmap[5][3] = 4
  const request = {
    method: 'POST',
    body: {
      telemetry: {
        runId: 'run-api-test-5678',
        levelId: level.id,
        mode: 'overstimulated',
        pathHeatmap: heatmap,
        favoriteQuietZone: null,
        firstMoveDirection: 'left',
        genuineMomentsOrder: [],
        burnedOutAt: null,
        previousCounterWorked: null,
        quietZoneVisits: {},
        counterTriggered: false,
        outcome: 'escaped',
      },
      memory: { lastCounters: ['old counter'] },
    },
  }
  let statusCode = 0
  let body
  const response = {
    status(code) { statusCode = code; return this },
    json(value) { body = value },
  }
  try {
    await hostHandler(request, response)
  } finally {
    for (const [index, key] of ['GEMINI_API_KEY', 'GROQ_API_KEY'].entries()) {
      if (saved[index] === undefined) delete process.env[key]
      else process.env[key] = saved[index]
    }
  }
  assert.equal(statusCode, 200)
  assert.equal(body.status, 'FALLBACK')
  assert.equal(body.runId, request.body.telemetry.runId)
  assert.equal(validateHostSuggestion(level, body, heatmap).ok, true)
})

test('AI Host retries a rejected Gemini counter with the validation reason', async () => {
  const savedKey = process.env.GEMINI_API_KEY
  const savedModel = process.env.GEMINI_MODEL
  const savedFetch = globalThis.fetch
  process.env.GEMINI_API_KEY = 'test-key'
  process.env.GEMINI_MODEL = 'test-model'
  const level = levels[0]
  const heatmap = Array.from({ length: GRID_HEIGHT }, () => Array(GRID_WIDTH).fill(0))
  heatmap[5][3] = 4
  const valid = {
    habit: 'You loop back through the buffet.',
    counter: 'A relative pauses by that aisle.',
    taunt: 'We saved you a spot.',
    npcs: [{ id: 0, waypoints: [[3, 5], [2, 5]] }],
    traps: [[3, 5]],
  }
  const prompts = []
  globalThis.fetch = async (_url, options) => {
    const body = JSON.parse(options.body)
    assert.equal(body.generationConfig.thinkingConfig.thinkingLevel, 'LOW')
    assert.equal('temperature' in body.generationConfig, false)
    prompts.push(body.contents[0].parts[0].text)
    const suggestion = prompts.length === 1 ? { ...valid, traps: [[3, 3]] } : valid
    return {
      ok: true,
      status: 200,
      async json() {
        return { candidates: [{ content: { parts: [{ text: JSON.stringify(suggestion) }] } }] }
      },
    }
  }
  const request = {
    method: 'POST',
    body: {
      telemetry: {
        runId: 'run-retry-test-9876',
        levelId: level.id,
        mode: 'overstimulated',
        pathHeatmap: heatmap,
        favoriteQuietZone: null,
        firstMoveDirection: 'left',
        genuineMomentsOrder: [],
        burnedOutAt: null,
        previousCounterWorked: null,
        quietZoneVisits: {},
        counterTriggered: false,
        outcome: 'escaped',
      },
      memory: { lastCounters: [] },
    },
  }
  let responseBody
  const response = {
    status() { return this },
    json(value) { responseBody = value },
  }
  try {
    await hostHandler(request, response)
  } finally {
    globalThis.fetch = savedFetch
    if (savedKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = savedKey
    if (savedModel === undefined) delete process.env.GEMINI_MODEL
    else process.env.GEMINI_MODEL = savedModel
  }
  assert.equal(prompts.length, 2)
  assert.match(prompts[1], /trap is on a wall or protected tile/)
  assert.equal(responseBody.status, 'VERIFIED')
  assert.equal(responseBody.runId, request.body.telemetry.runId)
})

test('AI Host uses documented default models, low reasoning, and 6000ms provider timeouts', async () => {
  const savedEnv = ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GROQ_API_KEY', 'GROQ_MODEL'].map((key) => process.env[key])
  const savedFetch = globalThis.fetch
  const savedTimeout = AbortSignal.timeout
  const savedConsoleError = console.error
  const requests = []
  const timeouts = []
  const logs = []
  const level = levels[0]
  const heatmap = Array.from({ length: GRID_HEIGHT }, () => Array(GRID_WIDTH).fill(0))
  heatmap[5][3] = 4
  const suggestion = {
    habit: 'You loop back through the buffet.',
    counter: 'A relative pauses by that aisle.',
    taunt: 'We saved you a spot.',
    npcs: [{ id: 0, waypoints: [[3, 5], [2, 5]] }],
    traps: [[3, 5]],
  }
  const telemetry = {
    runId: 'run-default-model-test-1234',
    levelId: level.id,
    mode: 'overstimulated',
    pathHeatmap: heatmap,
    favoriteQuietZone: null,
    firstMoveDirection: 'left',
    genuineMomentsOrder: [],
    burnedOutAt: null,
    previousCounterWorked: null,
    quietZoneVisits: {},
    counterTriggered: false,
    outcome: 'escaped',
  }
  const invoke = async () => {
    let statusCode = 0
    let body
    const response = {
      status(code) { statusCode = code; return this },
      json(value) { body = value },
    }
    await hostHandler({ method: 'POST', body: { telemetry, memory: { lastCounters: [], runs: [] } } }, response)
    return { statusCode, body }
  }
  try {
    process.env.GEMINI_API_KEY = 'gemini-test-secret'
    delete process.env.GEMINI_MODEL
    delete process.env.GROQ_API_KEY
    delete process.env.GROQ_MODEL
    AbortSignal.timeout = (milliseconds) => {
      timeouts.push(milliseconds)
      return new AbortController().signal
    }
    console.error = (...args) => logs.push(args.join(' '))
    globalThis.fetch = async (url, options) => {
      requests.push({ url: String(url), body: JSON.parse(options.body) })
      return {
        ok: true,
        status: 200,
        async json() {
          return { candidates: [{ content: { parts: [{ text: JSON.stringify(suggestion) }] } }] }
        },
      }
    }
    const gemini = await invoke()
    assert.equal(gemini.statusCode, 200)
    assert.match(requests[0].url, /models\/gemini-3\.6-flash:generateContent/)
    assert.equal(requests[0].body.generationConfig.thinkingConfig.thinkingLevel, 'LOW')
    assert.deepEqual(timeouts, [6000])

    requests.length = 0
    timeouts.length = 0
    process.env.GROQ_API_KEY = 'groq-test-secret'
    delete process.env.GEMINI_API_KEY
    globalThis.fetch = async (url, options) => {
      requests.push({ url: String(url), body: JSON.parse(options.body) })
      return {
        ok: true,
        status: 200,
        async json() {
          return { choices: [{ message: { content: JSON.stringify(suggestion) } }] }
        },
      }
    }
    const groq = await invoke()
    assert.equal(groq.statusCode, 200)
    assert.equal(requests[0].body.model, 'openai/gpt-oss-120b')
    assert.equal(requests[0].body.reasoning_effort, 'low')
    assert.equal(requests[0].body.reasoning_format, 'hidden')
    assert.deepEqual(timeouts, [6000])

    delete process.env.GEMINI_API_KEY
    globalThis.fetch = async () => { throw new Error('request failed groq-test-secret') }
    await invoke()
    assert.ok(logs.some((entry) => entry.includes('groq attempt 1 failed')))
    assert.ok(logs.every((entry) => !entry.includes('groq-test-secret')))
  } finally {
    globalThis.fetch = savedFetch
    AbortSignal.timeout = savedTimeout
    console.error = savedConsoleError
    for (const [index, key] of ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GROQ_API_KEY', 'GROQ_MODEL'].entries()) {
      if (savedEnv[index] === undefined) delete process.env[key]
      else process.env[key] = savedEnv[index]
    }
  }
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

test('AI Host rejects Daily Gathering telemetry so competitive runs cannot adapt', async () => {
  const level = levels[0]
  let statusCode = 0
  const response = {
    status(code) { statusCode = code; return this },
    json() {},
  }
  await hostHandler({
    method: 'POST',
    body: { telemetry: { levelId: level.id, mode: 'daily' } },
  }, response)
  assert.equal(statusCode, 400)
})

test('AI Host handles provider rate limits and malformed JSON with a validated fallback', async () => {
  const saved = ['GEMINI_API_KEY', 'GROQ_API_KEY'].map((key) => process.env[key])
  const savedFetch = globalThis.fetch
  const level = levels[0]
  const heatmap = Array.from({ length: GRID_HEIGHT }, () => Array(GRID_WIDTH).fill(0))
  heatmap[5][3] = 4
  const telemetry = {
    runId: 'run-provider-fallback-1111',
    levelId: level.id,
    mode: 'overstimulated',
    pathHeatmap: heatmap,
    favoriteQuietZone: null,
    firstMoveDirection: 'left',
    genuineMomentsOrder: [],
    burnedOutAt: null,
    previousCounterWorked: null,
    quietZoneVisits: {},
    counterTriggered: false,
    outcome: 'escaped',
  }
  const cases = [
    { name: '429 rate limit', response: { ok: false, status: 429 }, expectedCalls: 2 },
    {
      name: 'malformed JSON',
      response: { ok: true, status: 200, async json() { return { candidates: [{ content: { parts: [{ text: '{bad json' }] } }] } } },
      expectedCalls: 2,
    },
  ]
  try {
    for (const item of cases) {
      process.env.GEMINI_API_KEY = 'test-key'
      if (item.name === '429 rate limit') process.env.GROQ_API_KEY = 'test-groq-key'
      else delete process.env.GROQ_API_KEY
      let calls = 0
      globalThis.fetch = async () => {
        calls++
        return item.response
      }
      let statusCode = 0
      let body
      const response = {
        status(code) { statusCode = code; return this },
        json(value) { body = value },
      }
      await hostHandler({ method: 'POST', body: { telemetry, memory: { lastCounters: [], runs: [] } } }, response)
      assert.equal(statusCode, 200, item.name)
      assert.equal(body.status, 'FALLBACK', item.name)
      assert.equal(calls, item.expectedCalls, item.name)
      assert.equal(validateHostSuggestion(level, body, heatmap).ok, true, item.name)
    }
  } finally {
    globalThis.fetch = savedFetch
    for (const [index, key] of ['GEMINI_API_KEY', 'GROQ_API_KEY'].entries()) {
      if (saved[index] === undefined) delete process.env[key]
      else process.env[key] = saved[index]
    }
  }
})

test('score API validates submissions and uses only the server-side Supabase service key', async () => {
  const savedUrl = process.env.SUPABASE_URL
  const savedKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const savedFetch = globalThis.fetch
  process.env.SUPABASE_URL = 'https://project.supabase.co'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'server-only-test-key'
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return { ok: true, status: 201 }
  }
  const invoke = async (body) => {
    let statusCode = 0
    let responseBody
    const response = {
      status(code) { statusCode = code; return this },
      json(value) { responseBody = value },
    }
    await scoreHandler({ method: 'POST', body }, response)
    return { statusCode, responseBody }
  }
  try {
    assert.equal((await invoke({ nickname: 'A', mode: 'daily', score: 100, time_ms: 1000 })).statusCode, 400)
    assert.equal((await invoke({ nickname: 'Valid', mode: 'daily', score: -1, time_ms: 1000 })).statusCode, 400)
    assert.equal((await invoke({ nickname: 'Valid', mode: 'daily', score: 100, time_ms: 60001 })).statusCode, 400)
    const result = await invoke({ nickname: 'Valid', mode: 'daily', score: 100, time_ms: 1000 })
    assert.equal(result.statusCode, 201)
    assert.equal(requests.length, 1)
    assert.equal(requests[0].options.headers.apikey, 'server-only-test-key')
    assert.equal(JSON.parse(requests[0].options.body).nickname, 'Valid')
    assert.match(JSON.parse(requests[0].options.body).day_ist, /^\d{4}-\d{2}-\d{2}$/)
  } finally {
    globalThis.fetch = savedFetch
    if (savedUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = savedUrl
    if (savedKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = savedKey
  }
})

test('score API reports missing Supabase configuration for local fallback clients', async () => {
  const savedUrl = process.env.SUPABASE_URL
  const savedKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  delete process.env.SUPABASE_URL
  delete process.env.SUPABASE_SERVICE_ROLE_KEY
  let statusCode = 0
  const response = {
    status(code) { statusCode = code; return this },
    json() {},
  }
  try {
    await scoreHandler({ method: 'POST', body: { nickname: 'Valid', mode: 'daily', score: 1, time_ms: 1 } }, response)
  } finally {
    if (savedUrl === undefined) delete process.env.SUPABASE_URL
    else process.env.SUPABASE_URL = savedUrl
    if (savedKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY
    else process.env.SUPABASE_SERVICE_ROLE_KEY = savedKey
  }
  assert.equal(statusCode, 503)
})
