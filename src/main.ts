import './style.css'
import { createInitialState, exitDistanceInSteps, stepGame, worldSize } from './game'
import type { GameState } from './game'
import { levels } from './levelSchema'
import { renderGame } from './render'
import { AudioSystem } from './audio'
import { getDailyLeaderboard, getLocalLeaderboard, saveLocalScore, submitDailyScore } from './network'
import { saveBestScore } from './scores'
import type { HostAdaptation, HostMemory, HostTelemetry } from '../shared/aiHost'

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main class="shell">
    <canvas id="game" aria-label="Low Battery game area"></canvas>
    <header class="hud" aria-label="Game status">
      <div class="brand">LOW <span>BATTERY</span></div>
      <div class="hud-stats">
        <div class="stat"><small>SOCIAL BATTERY</small><div class="bar"><i id="battery-fill"></i></div><b id="battery-value">100%</b></div>
        <div class="stat"><small>ROUND</small><b id="time">60</b></div>
        <div class="stat"><small>JOY</small><b id="score">0</b></div>
        <div class="stat"><small>MULTIPLIER</small><b id="multiplier">1.0x</b></div>
        <div class="stat"><small>ROOM ENERGY</small><b id="energy">0 / 3</b></div>
      </div>
      <button id="mute" class="icon-button" type="button" aria-label="Mute sound">SOUND ON</button>
    </header>

    <section id="menu" class="overlay menu-overlay">
      <div class="eyebrow">A GAME ABOUT BEING A PERSON IN A ROOM</div>
      <h1>LOW<br><em>BATTERY</em></h1>
      <p class="tagline">Find the moments that feel like you.<br>Leave when you need to.</p>
      <div class="place-label">CHOOSE YOUR PLACE</div>
      <div class="place-row">
        ${levels.map((level, index) => `<button class="place${index === 0 ? ' active' : ''}" data-level="${level.id}" aria-pressed="${index === 0}">
          <span class="place-number">0${index + 1}</span><b>${level.title}</b><small>${level.venue}</small>
        </button>`).join('')}
      </div>
      <div id="place-description" class="place-description">${levels[0].description}</div>
      <button id="start" class="primary" type="button">ENTER THE ROOM <span>→</span></button>
      <div class="how-lines">
        <p><i>01</i> Small-talk cones drain your battery fast. Walls block their view.</p>
        <p><i>02</i> Quiet zones hide you and slowly recharge your Social Battery.</p>
        <p><i>03</i> Gather genuine moments, then reach the Quiet Exit to bank your score.</p>
      </div>
      <button id="leaderboard" class="menu-link" type="button">DAILY BOARD</button>
    </section>

    <section id="message" class="overlay message hidden" aria-live="polite">
      <div class="eyebrow" id="message-eyebrow">QUIET EXIT</div>
      <h2 id="message-title">YOU LEFT ON YOUR TERMS</h2>
      <p id="message-copy"></p>
      <button id="heatmap-toggle" class="heatmap-toggle" type="button" aria-pressed="false">SHOW RUN HEATMAP</button>
      <div class="message-actions">
        <button id="restart" class="primary" type="button">TRY AGAIN <span>R</span></button>
        <button id="menu-button" type="button">CHOOSE PLACE</button>
      </div>
    </section>

    <aside id="host-log" class="host-log" aria-label="Host's Log">
      <div class="host-log-heading"><b>HOST'S LOG</b><span id="host-status">OBSERVING</span></div>
      <div><small>HABIT SEEN</small><p id="host-habit">The Host is learning your route.</p></div>
      <div><small>COUNTER CHOSEN</small><p id="host-counter">Your next room adapts after this run.</p></div>
      <div class="host-log-meta">
        <span><small>VALIDATION STATUS</small><b id="host-validation">AWAITING RUN</b></span>
        <span><small>LAST COUNTER RESULT</small><b id="host-result">No counter result yet.</b></span>
      </div>
      <p id="host-line" class="host-line">Take your time. The room is paying attention.</p>
    </aside>

    <section id="info" class="overlay modal hidden" role="dialog" aria-modal="true">
      <button class="close" type="button" aria-label="Close">×</button>
      <div id="info-content"></div>
    </section>

    <div id="dpad" aria-label="Touch controls">
      <button data-key="up" aria-label="Move up">▲</button>
      <button data-key="left" aria-label="Move left">◀</button>
      <button data-key="down" aria-label="Move down">▼</button>
      <button data-key="right" aria-label="Move right">▶</button>
    </div>
    <button id="interact" type="button" aria-label="Use Quiet Exit">TAP</button>
  </main>
`

const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const shell = document.querySelector<HTMLElement>('.shell')!
const menu = document.querySelector<HTMLElement>('#menu')!
const message = document.querySelector<HTMLElement>('#message')!
const info = document.querySelector<HTMLElement>('#info')!
const audio = new AudioSystem()
let selectedLevel = levels[0]
let state: GameState = createInitialState(selectedLevel)
let lastTime = performance.now()
let running = false
let generation = 0
let latestCompletedRunId = ''
let showHeatmap = false
let moodSignature = ''
const hostAdaptations = new Map<string, HostAdaptation>()

function updateAudioMood(roomEnergy: number, anxious: boolean, quiet: boolean) {
  const signature = `${roomEnergy}:${anxious}:${quiet}`
  if (signature === moodSignature) return
  moodSignature = signature
  audio.updateMood(roomEnergy, anxious, quiet)
}

function readHostMemory(levelId: string): HostMemory {
  try {
    const raw = localStorage.getItem(`low-battery-host-memory:${levelId}`)
    if (!raw) return { lastCounters: [] }
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { lastCounters: [] }
    const counters = (parsed as { lastCounters?: unknown }).lastCounters
    return {
      lastCounters: Array.isArray(counters)
        ? counters.filter((item): item is string => typeof item === 'string').slice(-3)
        : [],
    }
  } catch {
    return { lastCounters: [] }
  }
}

function restoreHostAdaptation(levelId: string) {
  const cached = hostAdaptations.get(levelId)
  if (cached) return cached
  try {
    const raw = localStorage.getItem(`low-battery-host-adaptation:${levelId}`)
    if (!raw) return null
    const candidate: unknown = JSON.parse(raw)
    if (!candidate || typeof candidate !== 'object') return null
    const adaptation = candidate as HostAdaptation
    if (adaptation.status !== 'VERIFIED' && adaptation.status !== 'FALLBACK') return null
    if (!Array.isArray(adaptation.npcs) || !Array.isArray(adaptation.traps)) return null
    hostAdaptations.set(levelId, adaptation)
    return adaptation
  } catch {
    return null
  }
}

function updateHostLog(adaptation: HostAdaptation | null) {
  document.querySelector('#host-habit')!.textContent = adaptation?.habit ?? 'The Host is learning your route.'
  document.querySelector('#host-counter')!.textContent = adaptation?.counter ?? 'Your next room adapts after this run.'
  document.querySelector('#host-validation')!.textContent = adaptation?.status ?? 'AWAITING RUN'
  document.querySelector('#host-validation')!.className = adaptation?.status === 'VERIFIED' ? 'verified' : adaptation?.status === 'FALLBACK' ? 'fallback' : ''
  document.querySelector('#host-result')!.textContent = adaptation?.lastCounterResult ?? 'No counter result yet.'
  document.querySelector('#host-line')!.textContent = adaptation?.line ?? 'Take your time. The room is paying attention.'
  document.querySelector('#host-status')!.textContent = adaptation ? 'NEXT RUN READY' : 'OBSERVING'
}

function runTelemetrySnapshot(runState: GameState): HostTelemetry {
  return {
    ...runState.telemetry,
    pathHeatmap: runState.telemetry.pathHeatmap.map((row) => [...row]),
    genuineMomentsOrder: [...runState.telemetry.genuineMomentsOrder],
    quietZoneVisits: { ...runState.telemetry.quietZoneVisits },
    burnedOutAt: runState.telemetry.burnedOutAt ? [...runState.telemetry.burnedOutAt] as [number, number] : null,
  }
}

async function requestHost(runState: GameState, token: number) {
  const telemetry = runTelemetrySnapshot(runState)
  document.querySelector('#host-status')!.textContent = 'HOST THINKING'
  try {
    const response = await fetch('/api/host', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telemetry, memory: readHostMemory(runState.level.id) }),
      signal: AbortSignal.timeout(26000),
    })
    if (!response.ok) throw new Error(`Host returned HTTP ${response.status}`)
    const result = await response.json() as HostAdaptation
    if (token !== generation || selectedLevel.id !== runState.level.id
      || latestCompletedRunId !== telemetry.runId || result.runId !== telemetry.runId) return
    if (result.status !== 'VERIFIED' && result.status !== 'FALLBACK') throw new Error('Host response has an invalid validation status')
    hostAdaptations.set(runState.level.id, result)
    const oldMemory = readHostMemory(runState.level.id)
    const lastCounters = [...oldMemory.lastCounters, result.counter].slice(-3)
    try {
      localStorage.setItem(`low-battery-host-memory:${runState.level.id}`, JSON.stringify({ lastCounters }))
      localStorage.setItem(`low-battery-host-adaptation:${runState.level.id}`, JSON.stringify(result))
    } catch {
      // The in-memory adaptation still works if browser storage is unavailable.
    }
    updateHostLog(result)
  } catch {
    if (token === generation && selectedLevel.id === runState.level.id && latestCompletedRunId === telemetry.runId) {
      document.querySelector('#host-status')!.textContent = 'HOST OFFLINE'
      document.querySelector('#host-line')!.textContent = 'The room is still yours. Your next run can try again.'
    }
  }
}

const keys = new Set<string>()
const touchKeys = new Set<string>()

function resizeCanvas() {
  const aspect = worldSize.width / worldSize.height
  const width = window.innerWidth
  const height = window.innerHeight
  const cssWidth = Math.min(width, height * aspect)
  const cssHeight = cssWidth / aspect
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${cssHeight}px`
  canvas.style.left = `${width / 2}px`
  canvas.style.top = `${height / 2}px`
  canvas.width = Math.round(worldSize.width * pixelRatio)
  canvas.height = Math.round(worldSize.height * pixelRatio)
}
window.addEventListener('resize', resizeCanvas)
resizeCanvas()

function begin() {
  generation++
  state = createInitialState(selectedLevel, restoreHostAdaptation(selectedLevel.id))
  running = true
  showHeatmap = false
  shell.classList.remove('show-heatmap')
  document.querySelector('#heatmap-toggle')!.setAttribute('aria-pressed', 'false')
  document.querySelector('#heatmap-toggle')!.textContent = 'SHOW RUN HEATMAP'
  updateHostLog(state.adaptation)
  shell.classList.remove('finished')
  shell.classList.add('playing')
  menu.classList.add('hidden')
  message.classList.add('hidden')
  info.classList.add('hidden')
  audio.start()
  moodSignature = ''
  updateAudioMood(0, false, false)
  lastTime = performance.now()
}

function showMenu() {
  generation++
  shell.classList.remove('show-heatmap')
  running = false
  shell.classList.remove('playing')
  state = createInitialState(selectedLevel)
  menu.classList.remove('hidden')
  message.classList.add('hidden')
  info.classList.add('hidden')
}

function endRun() {
  if (!running) return
  running = false
  latestCompletedRunId = state.telemetry.runId
  shell.classList.remove('playing')
  shell.classList.add('finished')
  const escaped = state.status === 'escaped'
  const timedOut = state.status === 'timed-out'
  document.querySelector('#message-eyebrow')!.textContent = escaped ? 'QUIET EXIT · JOY BANKED' : timedOut ? 'THE GATHERING HAS ENDED' : 'SOCIAL BATTERY EMPTY'
  document.querySelector('#message-title')!.textContent = escaped ? 'YOU LEFT ON YOUR TERMS' : timedOut ? '60 SECONDS IN THE ROOM' : 'THE ROOM GOT TOO LOUD'
  const collected = state.moments.filter((moment) => moment.collected).length
  const isNewBest = escaped && saveBestScore(state.level.id, state.bankedScore)
  const resultCopy = escaped
    ? `ESCAPED WITH ${Math.round(state.battery)}% BATTERY LEFT${isNewBest ? ' — NEW BEST!' : ''} · ${state.bankedScore.toLocaleString()} JOY BANKED · ${collected} genuine moments · ${state.nearMissCount} boundaries held.`
    : timedOut
      ? `THE ROOM CLOSED WITH ${Math.round(state.score).toLocaleString()} JOY UNBANKED. ${collected} genuine moments · ${state.nearMissCount} boundaries held.`
      : `BURNED OUT ${exitDistanceInSteps(state)} STEPS FROM THE EXIT WITH ${Math.round(state.score).toLocaleString()} JOY. ${collected} genuine moments · unbanked Joy forfeited.`
  document.querySelector('#message-copy')!.textContent = resultCopy
  message.classList.remove('hidden')
  void requestHost(state, generation)
  if (escaped) {
    if (state.level.id === levels[0].id) saveLocalScore(state.bankedScore)
    void submitDailyScore(state.bankedScore)
  }
  updateAudioMood(0, false, false)
}

async function openLeaderboard() {
  document.querySelector('#info-content')!.innerHTML = `
    <div class="eyebrow">DAILY GATHERING</div><h2>LEADERBOARD</h2><p class="loading">Listening for the room...</p>
  `
  info.classList.remove('hidden')
  let rows = await getDailyLeaderboard()
  if (!rows.length) rows = getLocalLeaderboard()
  const container = document.querySelector('#info-content')!
  container.querySelector('.loading')?.remove()
  container.insertAdjacentHTML('beforeend', rows.length
    ? rows.map((row, i) => `<div class="leader-row"><b>${String(i + 1).padStart(2, '0')}</b><span>${row.name}</span><strong>${row.score.toLocaleString()}</strong></div>`).join('')
    : '<p class="loading">No scores yet. Make a Quiet Exit to start the board.</p>')
}

document.querySelector('#start')!.addEventListener('click', begin)
document.querySelector('#restart')!.addEventListener('click', begin)
document.querySelector('#heatmap-toggle')!.addEventListener('click', (event) => {
  showHeatmap = !showHeatmap
  shell.classList.toggle('show-heatmap', showHeatmap)
  const button = event.currentTarget as HTMLButtonElement
  button.setAttribute('aria-pressed', String(showHeatmap))
  button.textContent = showHeatmap ? 'HIDE RUN HEATMAP' : 'SHOW RUN HEATMAP'
})
document.querySelector('#menu-button')!.addEventListener('click', showMenu)
document.querySelector('#leaderboard')!.addEventListener('click', openLeaderboard)
document.querySelector('.close')!.addEventListener('click', () => info.classList.add('hidden'))

document.querySelectorAll<HTMLButtonElement>('.place').forEach((button) => {
  button.addEventListener('click', () => {
    const level = levels.find((candidate) => candidate.id === button.dataset.level)
    if (!level) throw new Error(`Unknown place selected: ${button.dataset.level}`)
    selectedLevel = level
    generation++
    updateHostLog(restoreHostAdaptation(level.id))
    document.querySelectorAll('.place').forEach((place) => {
      place.classList.remove('active')
      place.setAttribute('aria-pressed', 'false')
    })
    button.classList.add('active')
    button.setAttribute('aria-pressed', 'true')
    document.querySelector('#place-description')!.textContent = level.description
  })
})

document.querySelector('#mute')!.addEventListener('click', (event) => {
  const muted = audio.toggle()
  ;(event.currentTarget as HTMLButtonElement).textContent = muted ? 'SOUND OFF' : 'SOUND ON'
})

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase()
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright'].includes(key)) {
    event.preventDefault()
    keys.add(key)
  }
  if (key === 'r' && !event.repeat) begin()
  if (key === 'm' && !event.repeat) {
    const muted = audio.toggle()
    document.querySelector('#mute')!.textContent = muted ? 'SOUND OFF' : 'SOUND ON'
  }
  if ((key === 'e' || key === ' ') && !event.repeat) state.interactRequested = true
})
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()))

document.querySelectorAll<HTMLButtonElement>('#dpad button').forEach((button) => {
  const key = button.getAttribute('data-key')!
  const map: Record<string, string> = { up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright' }
  const down = (event: Event) => { event.preventDefault(); touchKeys.add(map[key]) }
  const up = (event: Event) => { event.preventDefault(); touchKeys.delete(map[key]) }
  button.addEventListener('pointerdown', down)
  button.addEventListener('pointerup', up)
  button.addEventListener('pointercancel', up)
  button.addEventListener('pointerleave', up)
})
document.querySelector('#interact')!.addEventListener('pointerdown', (event) => {
  event.preventDefault()
  state.interactRequested = true
})

function animate(now: number) {
  const dt = Math.min((now - lastTime) / 1000, 0.05)
  lastTime = now
  if (running) {
    stepGame(state, dt, new Set([...keys, ...touchKeys]), audio)
    document.querySelector('#battery-fill')!.setAttribute('style', `width:${Math.max(0, state.battery)}%`)
    document.querySelector('#battery-value')!.textContent = `${Math.ceil(state.battery)}%`
    document.querySelector('#time')!.textContent = Math.min(60, Math.ceil(state.timeLeft)).toString()
    document.querySelector('#score')!.textContent = Math.floor(state.score).toLocaleString()
    document.querySelector('#multiplier')!.textContent = `${state.joyMultiplier.toFixed(1)}x`
    document.querySelector('#energy')!.textContent = `${state.roomEnergy} / 3`
    updateAudioMood(state.roomEnergy, state.inVision || state.pitchActive || state.inAiTrap, Boolean(state.quietZone))
    if (state.status !== 'playing') endRun()
  }
  renderGame(canvas, state, showHeatmap, showHeatmap
    ? hostAdaptations.get(state.level.id) ?? state.adaptation
    : null)
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
