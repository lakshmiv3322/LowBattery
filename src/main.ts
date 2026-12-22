import './style.css'
import { createInitialState, dailyTwistForDate, exitDistanceInSteps, RUN_TWISTS, stepGame, worldSize, ROUND_SECONDS } from './game'
import type { GameMode, GameState, RunTwist } from './game'
import { createDailyLevel, getIstDateString, levels } from './levelSchema'
import { renderGame, renderIntro } from './render'
import { AudioSystem } from './audio'
import { getLeaderboard, submitScore } from './network'
import { escapeStars, getBestStars, getDailyStreak, recordDailyWin, saveBestScore, saveBestStars } from './scores'
import type { HostAdaptation, HostMemory, HostTelemetry } from '../shared/aiHost'

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <main class="shell">
    <canvas id="game" aria-label="Low Battery game area"></canvas>
    <header class="hud" aria-label="Game status">
      <div class="brand">LOW <span>BATTERY</span></div>
      <div class="hud-stats">
        <div class="stat battery-stat"><small>SOCIAL BATTERY</small><div class="battery-readout">
          <span class="battery-icon" aria-hidden="true"><i id="battery-icon-fill"></i></span>
          <div class="bar"><i id="battery-fill"></i></div><b id="battery-value">100%</b>
        </div></div>
        <div class="stat"><small>ROUND</small><b id="time">60</b></div>
        <div class="stat"><small>JOY</small><b id="score">0</b></div>
        <div class="stat"><small>MULTIPLIER</small><b id="multiplier">1.0x</b></div>
        <div class="stat"><small>ROOM ENERGY</small><b id="energy">0 / 3</b></div>
        <div id="moment-medallions" class="moment-medallions" aria-label="Genuine moments collected"></div>
      </div>
      <button id="mute" class="icon-button" type="button" aria-label="Mute sound">SOUND ON</button>
    </header>
    <div id="rotate-hint" class="rotate-hint">Rotate your phone for landscape play.</div>
    <button id="intro-skip" type="button" aria-label="Skip intro">SKIP <kbd>SPACE</kbd></button>

    <section id="menu" class="overlay menu-overlay">
      <div class="menu-card">
      <div class="eyebrow">A GAME ABOUT BEING A PERSON IN A ROOM</div>
      <h1>LOW<br><em>BATTERY</em></h1>
      <p class="tagline">Find the moments that feel like you.<br>Leave when you need to.</p>
      <div class="place-label">CHOOSE YOUR GATHERING</div>
      <div class="mode-row" role="radiogroup" aria-label="Game mode">
        <button class="mode" data-mode="daily" role="radio" aria-checked="false">
          <b>DAILY GATHERING</b><small>Shared map · AI off</small>
        </button>
        <button class="mode active" data-mode="overstimulated" role="radio" aria-checked="true">
          <b>AI HOST MODE</b><small>Adaptive guests · 10-run memory</small>
        </button>
      </div>
      <div id="daily-date" class="place-description hidden"></div>
      <div id="place-picker">
      <div class="place-label">CHOOSE YOUR PLACE</div>
      <div class="place-row">
        ${levels.map((level, index) => `<button class="place${index === 0 ? ' active' : ''}" data-level="${level.id}" aria-pressed="${index === 0}">
          <span class="place-number">0${index + 1}</span><b>${level.title}</b><small>${level.venue}</small>
        </button>`).join('')}
      </div>
      <div id="place-description" class="place-description">${levels[0].description}</div>
      </div>
      <aside class="twist-card" id="menu-twist-card" aria-live="polite">
        <span class="twist-icon" id="menu-twist-icon">✦</span>
        <span class="twist-copy"><small id="menu-twist-heading">RUN TWIST</small><b id="menu-twist-title">Power Cut</b><span id="menu-twist-description"></span></span>
      </aside>
      <button id="start" class="primary" type="button">ENTER THE ROOM <span>→</span></button>
      <div class="how-lines">
        <p><i>01</i> Small-talk cones drain your battery fast. Walls block their view.</p>
        <p><i>02</i> Quiet zones hide you and slowly recharge your Social Battery.</p>
        <p><i>03</i> Gather genuine moments, then reach the Quiet Exit to bank your score.</p>
      </div>
      <button id="leaderboard" class="menu-link" type="button">AI HOST BOARD</button>
      </div>
    </section>

    <section id="message" class="overlay message hidden" aria-live="polite">
      <div class="eyebrow" id="message-eyebrow">QUIET EXIT</div>
      <h2 id="message-title">YOU LEFT ON YOUR TERMS</h2>
      <div class="result-ornaments">
        <div class="result-portrait"><span id="result-face">🙂</span><small>YOUR VIBE</small></div>
        <div class="result-battery">
          <small>SOCIAL BATTERY</small>
          <span class="result-battery-icon"><i id="result-battery-fill"></i></span>
          <b id="result-battery-value">100%</b>
        </div>
      </div>
      <p id="message-copy"></p>
      <div id="result-stars" class="result-stars hidden" aria-live="polite"></div>
      <p id="result-streak" class="result-streak hidden"></p>
      <aside class="twist-card result-twist-card" id="result-twist-card" aria-live="polite">
        <span class="twist-icon" id="result-twist-icon">✦</span>
        <span class="twist-copy"><small>NEXT RUN TWIST</small><b id="result-twist-title"></b><span id="result-twist-description"></span></span>
      </aside>
      <form id="score-form" class="score-form hidden">
        <label for="nickname">NICKNAME</label>
        <input id="nickname" name="nickname" minlength="2" maxlength="16" required autocomplete="nickname" value="PLAYER" />
        <button class="score-submit" type="submit">SAVE SCORE</button>
        <span id="score-status" aria-live="polite"></span>
      </form>
      <button id="heatmap-toggle" class="heatmap-toggle" type="button" aria-pressed="false">SHOW RUN HEATMAP</button>
      <div class="copy-score-row"><button id="copy-score" type="button">COPY MY SCORE</button><span id="copy-status" aria-live="polite"></span></div>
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
    <aside id="host-speech" class="host-speech hidden" aria-live="polite">
      <div class="host-speech-label">THE HOST NOTICED</div>
      <p id="host-speech-habit"></p>
      <p id="host-speech-taunt"></p>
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
    <div id="controls-hint" aria-hidden="true">
      <span><b>WASD</b> Move</span>
      <span><b>E</b> Quiet Exit</span>
      <span><b>R</b> Restart</span>
      <span><b>M</b> Mute</span>
    </div>
    <div id="player-badge" aria-hidden="true">
      <div id="player-face">😌</div>
      <div class="player-badge-meta">
        <small>YOUR VIBE</small>
        <b id="player-mood">CALM</b>
      </div>
    </div>
  </main>
`

const canvas = document.querySelector<HTMLCanvasElement>('#game')!
const shell = document.querySelector<HTMLElement>('.shell')!
const menu = document.querySelector<HTMLElement>('#menu')!
const message = document.querySelector<HTMLElement>('#message')!
const info = document.querySelector<HTMLElement>('#info')!
const audio = new AudioSystem()
let selectedLevel = levels[0]
let gameMode: GameMode = 'overstimulated'
let dailyDateIst = getIstDateString()
let queuedTwist: RunTwist = randomRunTwist()
let state: GameState = createInitialState(selectedLevel)
let lastTime = performance.now()
let running = false
let phase: 'menu' | 'intro' | 'playing' | 'result' = 'menu'
let introElapsed = 0
let introBatteryCost = false
let generation = 0
let hostContextVersion = 0
let showHeatmap = false
let leaderboardRequestId = 0
let moodSignature = ''
const hostAdaptations = new Map<string, HostAdaptation>()
const hostRequestSequence = new Map<string, number>()
const pendingHostRequests = new Set<string>()
let hostSpeechRemaining = 0
let momentSignature = ''
let lastRunStars = 0
let lastDailyStreak = 0

shell.classList.remove('daily-mode')
document.querySelector('#daily-date')!.textContent = `TODAY'S SHARED MAP · ${dailyDateIst} IST`
try {
  const savedNickname = localStorage.getItem('low-battery-nickname')
  if (savedNickname) document.querySelector<HTMLInputElement>('#nickname')!.value = savedNickname
} catch {
  // Nickname persistence is optional; the form remains usable.
}

function updateAudioMood(roomEnergy: number, anxious: boolean, quiet: boolean) {
  const signature = `${roomEnergy}:${anxious}:${quiet}`
  if (signature === moodSignature) return
  moodSignature = signature
  audio.updateMood(roomEnergy, anxious, quiet)
}

function updateMomentMedallions() {
  const signature = state.moments.map((moment) => `${moment.id}:${moment.collected}`).join('|')
  if (signature === momentSignature) return
  momentSignature = signature
  const container = document.querySelector<HTMLElement>('#moment-medallions')!
  container.replaceChildren(...state.moments.map((moment) => {
    const badge = document.createElement('span')
    badge.className = `moment-medallion${moment.collected ? ' collected' : ''}${moment.kind === 'memory' ? ' core-memory' : ''}`
    badge.textContent = moment.kind === 'memory' ? '◆' : '♥'
    badge.title = moment.name
    badge.setAttribute('aria-label', `${moment.name}: ${moment.collected ? 'collected' : 'not collected'}`)
    return badge
  }))
}
updateMomentMedallions()

function randomRunTwist(): RunTwist {
  const twists = Object.keys(RUN_TWISTS) as RunTwist[]
  return twists[Math.floor(Math.random() * twists.length)]
}

function twistForCurrentMode(): RunTwist {
  return gameMode === 'daily' ? dailyTwistForDate(dailyDateIst) : randomRunTwist()
}

function updateTwistCards(twist: RunTwist, heading = 'RUN TWIST') {
  const details = RUN_TWISTS[twist]
  for (const prefix of ['menu', 'result']) {
    document.querySelector(`#${prefix}-twist-icon`)!.textContent = details.icon
    document.querySelector(`#${prefix}-twist-title`)!.textContent = details.title
    document.querySelector(`#${prefix}-twist-description`)!.textContent = details.description
  }
  document.querySelector('#menu-twist-heading')!.textContent = heading
}
updateTwistCards(queuedTwist)

function readHostMemory(): HostMemory {
  try {
    const raw = localStorage.getItem('low-battery-host-memory:overstimulated')
    if (!raw) return { lastCounters: [], runs: [] }
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return { lastCounters: [], runs: [] }
    const counters = (parsed as { lastCounters?: unknown }).lastCounters
    const runs = (parsed as { runs?: unknown }).runs
    return {
      lastCounters: Array.isArray(counters)
        ? counters.filter((item): item is string => typeof item === 'string').slice(-10)
        : [],
      runs: Array.isArray(runs) ? runs.slice(-10) as NonNullable<HostMemory['runs']> : [],
    }
  } catch {
    return { lastCounters: [], runs: [] }
  }
}

function appendHostRun(memory: HostMemory, telemetry: HostTelemetry): HostMemory {
  const topTiles = telemetry.pathHeatmap.flatMap((row, y) => row.map((count, x) => ({ count, point: [x, y] as [number, number] })))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map((entry) => entry.point)
  return {
    lastCounters: memory.lastCounters.slice(-10),
    runs: [...(memory.runs ?? []), {
      favoriteQuietZone: telemetry.favoriteQuietZone,
      firstMoveDirection: telemetry.firstMoveDirection,
      counterWorked: telemetry.previousCounterWorked,
      outcome: telemetry.outcome,
      topTiles,
    }].slice(-10),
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
  document.querySelector('#host-status')!.textContent = adaptation?.status === 'FALLBACK'
    ? 'RULE-BASED FALLBACK'
    : adaptation ? 'NEXT RUN READY' : 'OBSERVING'
}

function showHostThinking() {
  document.querySelector('#host-status')!.textContent = 'HOST IS THINKING...'
  document.querySelector('#host-habit')!.textContent = 'Reviewing your route...'
  document.querySelector('#host-counter')!.textContent = 'Choosing what to change next...'
  document.querySelector('#host-validation')!.textContent = 'IN PROGRESS'
  document.querySelector('#host-validation')!.className = ''
  document.querySelector('#host-line')!.textContent = 'Host is thinking...'
}

function showHostSpeech(adaptation: HostAdaptation | null) {
  const speech = document.querySelector<HTMLElement>('#host-speech')!
  if (gameMode !== 'overstimulated') {
    hostSpeechRemaining = 0
    speech.classList.add('hidden')
    return
  }
  document.querySelector('#host-speech-habit')!.textContent = adaptation?.habit
    ?? "I'm still learning how you move through a room."
  document.querySelector('#host-speech-taunt')!.textContent = adaptation?.taunt
    ?? "Let's see what you do with this place."
  hostSpeechRemaining = 3
  speech.classList.remove('hidden')
  positionHostSpeech()
}

function positionHostSpeech() {
  const speech = document.querySelector<HTMLElement>('#host-speech')!
  if (speech.classList.contains('hidden')) return
  const width = speech.offsetWidth
  const height = speech.offsetHeight
  const margin = 16
  const canvasRect = canvas.getBoundingClientRect()
  const playerX = canvasRect.left + (state.player.x / worldSize.width) * canvasRect.width
  const playerY = canvasRect.top + (state.player.y / worldSize.height) * canvasRect.height
  const candidates = [
    { left: margin, top: 76 },
    { left: shell.clientWidth - width - margin, top: 76 },
    { left: margin, top: shell.clientHeight - height - margin },
    { left: shell.clientWidth - width - margin, top: shell.clientHeight - height - margin },
  ]
  const avoidsPlayer = (candidate: { left: number; top: number }) =>
    playerX < candidate.left - 28 || playerX > candidate.left + width + 28
    || playerY < candidate.top - 28 || playerY > candidate.top + height + 28
  const safeCandidates = candidates.filter(avoidsPlayer)
  const options = safeCandidates.length ? safeCandidates : candidates
  const best = options.reduce((bestCandidate, candidate) => {
    const distance = Math.hypot(
      playerX - (candidate.left + width / 2),
      playerY - (candidate.top + height / 2),
    )
    return distance > bestCandidate.distance ? { candidate, distance } : bestCandidate
  }, { candidate: options[0], distance: -1 }).candidate
  speech.style.left = `${Math.max(margin, best.left)}px`
  speech.style.top = `${Math.max(margin, best.top)}px`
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

async function requestHost(runState: GameState) {
  const telemetry = runTelemetrySnapshot(runState)
  const contextVersion = hostContextVersion
  const requestSequence = (hostRequestSequence.get(runState.level.id) ?? 0) + 1
  hostRequestSequence.set(runState.level.id, requestSequence)
  const memory = appendHostRun(readHostMemory(), telemetry)
  try {
    localStorage.setItem('low-battery-host-memory:overstimulated', JSON.stringify(memory))
  } catch {
    // The host can still adapt to the current run if persistent memory is unavailable.
  }
  pendingHostRequests.add(runState.level.id)
  showHostThinking()
  try {
    const response = await fetch('/api/host', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ telemetry, memory }),
      signal: AbortSignal.timeout(26000),
    })
    if (!response.ok) throw new Error(`Host returned HTTP ${response.status}`)
    const result = await response.json() as HostAdaptation
    if (hostRequestSequence.get(runState.level.id) !== requestSequence) return
    pendingHostRequests.delete(runState.level.id)
    if (hostContextVersion !== contextVersion
      || gameMode !== 'overstimulated' || selectedLevel.id !== runState.level.id
      || result.runId !== telemetry.runId) return
    if (result.status !== 'VERIFIED' && result.status !== 'FALLBACK') throw new Error('Host response has an invalid validation status')
    hostAdaptations.set(runState.level.id, result)
    const lastCounters = [...memory.lastCounters, result.counter].slice(-10)
    try {
      localStorage.setItem('low-battery-host-memory:overstimulated', JSON.stringify({ ...memory, lastCounters }))
      localStorage.setItem(`low-battery-host-adaptation:${runState.level.id}`, JSON.stringify(result))
    } catch {
      // The in-memory adaptation still works if browser storage is unavailable.
    }
    updateHostLog(result)
  } catch {
    if (hostRequestSequence.get(runState.level.id) === requestSequence) {
      pendingHostRequests.delete(runState.level.id)
    }
    if (hostRequestSequence.get(runState.level.id) === requestSequence
      && hostContextVersion === contextVersion
      && gameMode === 'overstimulated'
      && selectedLevel.id === runState.level.id) {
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
  const touchLayout = window.matchMedia('(max-width: 700px), (pointer: coarse)').matches
  const portraitPhone = touchLayout && height > width
  shell.classList.toggle('portrait-phone', portraitPhone)

  const hudHeight = document.querySelector<HTMLElement>('.hud')!.getBoundingClientRect().height
  const leftMargin = 16
  const sidePanelSpace = 300
  const minimumSideLayoutWidth = 640
  const top = hudHeight + 8 + (portraitPhone ? 42 : 0)
  const bottom = height - (touchLayout ? 190 : 0)
  const availableHeight = Math.max(0, bottom - top)
  const availableWidthWithPanel = width - leftMargin - sidePanelSpace
  const panelWidth = gameMode === 'overstimulated'
    && Math.min(availableWidthWithPanel, availableHeight * aspect) >= minimumSideLayoutWidth
    ? sidePanelSpace
    : 0
  shell.classList.toggle('host-log-side', panelWidth > 0)
  const availableWidth = Math.max(0, width - leftMargin - (panelWidth || leftMargin))
  const cssWidth = Math.min(availableWidth, availableHeight * aspect)
  const cssHeight = cssWidth / aspect
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${cssHeight}px`
  canvas.style.left = `${leftMargin + availableWidth / 2}px`
  canvas.style.top = `${top + availableHeight / 2}px`
  canvas.width = Math.round(worldSize.width * pixelRatio)
  canvas.height = Math.round(worldSize.height * pixelRatio)
}
window.addEventListener('resize', resizeCanvas)
window.visualViewport?.addEventListener('resize', resizeCanvas)
resizeCanvas()

function begin(playIntro = false) {
  const restarting = running || phase === 'intro'
  generation++
  dailyDateIst = getIstDateString()
  document.querySelector('#daily-date')!.textContent = `TODAY'S SHARED MAP · ${dailyDateIst} IST`
  const runLevel = gameMode === 'daily' ? createDailyLevel(dailyDateIst) : selectedLevel
  const adaptation = gameMode === 'overstimulated' ? restoreHostAdaptation(runLevel.id) : null
  const twist = gameMode === 'daily'
    ? dailyTwistForDate(dailyDateIst)
    : restarting ? randomRunTwist() : queuedTwist
  queuedTwist = gameMode === 'daily' ? dailyTwistForDate(dailyDateIst) : randomRunTwist()
  updateTwistCards(queuedTwist, 'NEXT RUN TWIST')
  state = createInitialState(runLevel, adaptation, undefined, gameMode, twist)
  updateMomentMedallions()
  showHeatmap = false
  shell.classList.remove('show-heatmap')
  shell.classList.toggle('daily-mode', gameMode === 'daily')
  document.querySelector('#heatmap-toggle')!.setAttribute('aria-pressed', 'false')
  document.querySelector('#heatmap-toggle')!.textContent = 'SHOW RUN HEATMAP'
  document.querySelector('#score-form')!.classList.add('hidden')
  document.querySelector('#score-status')!.textContent = ''
  shell.classList.remove('finished')
  shell.classList.remove('playing', 'intro-phase')
  menu.classList.add('hidden')
  message.classList.add('hidden')
  info.classList.add('hidden')
  audio.start()
  moodSignature = ''
  if (playIntro) {
    phase = 'intro'
    introElapsed = 0
    introBatteryCost = `${runLevel.id} ${runLevel.venue}`.toLowerCase().includes('wedding')
    running = false
    shell.classList.add('intro-phase')
    audio.playIntroChord()
  } else {
    startGameplay()
  }
  lastTime = performance.now()
}

function startGameplay() {
  if (introBatteryCost) state.battery = Math.max(0, state.battery - 8)
  introBatteryCost = false
  phase = 'playing'
  running = true
  introElapsed = 0
  keys.clear()
  touchKeys.clear()
  state.interactRequested = false
  shell.classList.remove('intro-phase')
  shell.classList.add('playing')
  if (gameMode === 'overstimulated' && !state.adaptation && pendingHostRequests.has(state.level.id)) showHostThinking()
  else updateHostLog(state.adaptation)
  showHostSpeech(state.adaptation)
  moodSignature = ''
  updateAudioMood(0, false, false)
  lastTime = performance.now()
}

function showMenu() {
  generation++
  phase = 'menu'
  shell.classList.remove('show-heatmap')
  running = false
  shell.classList.remove('playing', 'intro-phase')
  shell.classList.remove('finished', 'show-heatmap')
  shell.classList.toggle('daily-mode', gameMode === 'daily')
  state = createInitialState(selectedLevel, null, undefined, gameMode)
  queuedTwist = twistForCurrentMode()
  updateTwistCards(queuedTwist)
  momentSignature = ''
  updateMomentMedallions()
  hostSpeechRemaining = 0
  document.querySelector('#host-speech')!.classList.add('hidden')
  menu.classList.remove('hidden')
  message.classList.add('hidden')
  info.classList.add('hidden')
}

function endRun() {
  if (!running) return
  running = false
  phase = 'result'
  shell.classList.remove('playing')
  shell.classList.add('finished')
  const escaped = state.status === 'escaped'
  const timedOut = state.status === 'timed-out'
  document.querySelector('#message-eyebrow')!.textContent = escaped ? 'QUIET EXIT · JOY BANKED' : timedOut ? 'THE GATHERING HAS ENDED' : 'SOCIAL BATTERY EMPTY'
  document.querySelector('#message-title')!.textContent = escaped ? 'YOU LEFT ON YOUR TERMS' : timedOut ? '60 SECONDS IN THE ROOM' : 'THE ROOM GOT TOO LOUD'
  const collected = state.moments.filter((moment) => moment.collected).length
  lastRunStars = escaped ? escapeStars(collected, state.moments.length, state.battery) : 0
  if (escaped) saveBestStars(state.level.id, lastRunStars)
  const bestStars = getBestStars(state.level.id)
  lastDailyStreak = state.mode === 'daily'
    ? escaped ? recordDailyWin(dailyDateIst) : getDailyStreak(dailyDateIst)
    : 0
  const isNewBest = escaped && saveBestScore(state.level.id, state.bankedScore)
  const resultCopy = escaped
    ? `ESCAPED WITH ${Math.round(state.battery)}% BATTERY LEFT${isNewBest ? ' — NEW BEST!' : ''} · ${state.bankedScore.toLocaleString()} JOY BANKED · ${collected} genuine moments · ${state.nearMissCount} boundaries held.`
    : timedOut
      ? `THE ROOM CLOSED WITH ${Math.round(state.score).toLocaleString()} JOY UNBANKED. ${collected} genuine moments · ${state.nearMissCount} boundaries held.`
      : `BURNED OUT ${exitDistanceInSteps(state)} STEPS FROM THE EXIT WITH ${Math.round(state.score).toLocaleString()} JOY. ${collected} genuine moments · unbanked Joy forfeited.`
  document.querySelector('#message-copy')!.textContent = resultCopy
  const resultStars = document.querySelector<HTMLElement>('#result-stars')!
  resultStars.classList.toggle('hidden', !escaped)
  resultStars.textContent = escaped
    ? `${'★'.repeat(lastRunStars)}${'☆'.repeat(3 - lastRunStars)}  ${lastRunStars} STAR${lastRunStars === 1 ? '' : 'S'} · BEST ${bestStars}`
    : ''
  const resultStreak = document.querySelector<HTMLElement>('#result-streak')!
  resultStreak.classList.toggle('hidden', state.mode !== 'daily')
  resultStreak.textContent = state.mode === 'daily'
    ? `DAILY STREAK · ${lastDailyStreak} DAY${lastDailyStreak === 1 ? '' : 'S'}`
    : ''
  document.querySelector('#result-face')!.textContent = escaped ? '🙂' : timedOut ? '😮‍💨' : '😵‍💫'
  document.querySelector<HTMLElement>('#result-battery-fill')!.style.width = `${Math.max(0, state.battery)}%`
  document.querySelector('#result-battery-value')!.textContent = `${Math.round(state.battery)}%`
  document.querySelector('#copy-status')!.textContent = ''
  updateTwistCards(queuedTwist, 'NEXT RUN TWIST')
  document.querySelector('#score-form')!.classList.toggle('hidden', !escaped)
  document.querySelector('#score-status')!.textContent = ''
  message.classList.remove('hidden')
  if (gameMode === 'overstimulated') void requestHost(state)
  updateAudioMood(0, false, false)
}

async function openLeaderboard() {
  const requestId = ++leaderboardRequestId
  const boardMode = gameMode
  document.querySelector('#info-content')!.innerHTML = `
    <div class="eyebrow">${boardMode === 'daily' ? 'DAILY GATHERING' : 'AI HOST MODE'}</div><h2>LEADERBOARD</h2><p class="loading">Listening for the room...</p>
  `
  info.classList.remove('hidden')
  const boardDay = getIstDateString()
  const rows = await getLeaderboard(boardMode, boardDay)
  if (requestId !== leaderboardRequestId || boardMode !== gameMode || info.classList.contains('hidden')) return
  const container = document.querySelector('#info-content')!
  container.querySelector('.loading')?.remove()
  container.insertAdjacentHTML('beforeend', rows.length
    ? rows.map((row, i) => `<div class="leader-row"><b>${String(i + 1).padStart(2, '0')}</b><span>${escapeHtml(row.nickname)}</span><strong>${row.score.toLocaleString()}</strong></div>`).join('')
    : '<p class="loading">No scores yet. Make a Quiet Exit to start the board.</p>')
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]!)
}

document.querySelectorAll<HTMLButtonElement>('.mode').forEach((button) => {
  button.addEventListener('click', () => {
    const nextMode = button.dataset.mode
    if (nextMode !== 'daily' && nextMode !== 'overstimulated') return
    gameMode = nextMode
    queuedTwist = twistForCurrentMode()
    updateTwistCards(queuedTwist)
    generation++
    hostContextVersion++
    leaderboardRequestId++
    document.querySelectorAll('.mode').forEach((modeButton) => {
      modeButton.classList.toggle('active', modeButton === button)
      modeButton.setAttribute('aria-checked', String(modeButton === button))
    })
    document.querySelector('#place-picker')!.classList.toggle('hidden', gameMode === 'daily')
    document.querySelector('#daily-date')!.classList.toggle('hidden', gameMode !== 'daily')
    shell.classList.toggle('daily-mode', gameMode === 'daily')
    document.querySelector('#leaderboard')!.textContent = gameMode === 'daily' ? 'DAILY BOARD' : 'AI HOST BOARD'
    updateHostLog(gameMode === 'overstimulated' ? restoreHostAdaptation(selectedLevel.id) : null)
    resizeCanvas()
  })
})

document.querySelector('#start')!.addEventListener('click', () => begin(true))
document.querySelector('#restart')!.addEventListener('click', () => begin(false))
document.querySelector('#intro-skip')!.addEventListener('click', startGameplay)
document.querySelector('#heatmap-toggle')!.addEventListener('click', (event) => {
  showHeatmap = !showHeatmap
  shell.classList.toggle('show-heatmap', showHeatmap)
  const button = event.currentTarget as HTMLButtonElement
  button.setAttribute('aria-pressed', String(showHeatmap))
  button.textContent = showHeatmap ? 'HIDE RUN HEATMAP' : 'SHOW RUN HEATMAP'
})
document.querySelector('#copy-score')!.addEventListener('click', async () => {
  const outcome = state.status === 'escaped'
    ? `escaped with ${Math.round(state.battery)}% battery and ${state.bankedScore.toLocaleString()} Joy`
    : `earned ${Math.round(state.score).toLocaleString()} unbanked Joy`
  const stars = lastRunStars ? ` · ${lastRunStars}/3 stars` : ''
  const streak = state.mode === 'daily' ? ` · ${lastDailyStreak}-day Daily streak` : ''
  try {
    if (!navigator.clipboard) throw new Error('Clipboard access is unavailable')
    await navigator.clipboard.writeText(`Low Battery — ${state.level.title}: ${outcome}${stars}${streak}`)
    document.querySelector('#copy-status')!.textContent = 'COPIED!'
  } catch {
    document.querySelector('#copy-status')!.textContent = 'COPY UNAVAILABLE'
  }
})
document.querySelector('#menu-button')!.addEventListener('click', showMenu)
document.querySelector('#leaderboard')!.addEventListener('click', openLeaderboard)
document.querySelector('.close')!.addEventListener('click', () => {
  leaderboardRequestId++
  info.classList.add('hidden')
})
document.querySelector<HTMLFormElement>('#score-form')!.addEventListener('submit', (event) => {
  event.preventDefault()
  if (state.status !== 'escaped') return
  const formGeneration = generation
  const input = document.querySelector<HTMLInputElement>('#nickname')!
  const nickname = input.value.trim()
  if (!input.reportValidity() || Array.from(nickname).length < 2 || Array.from(nickname).length > 16) return
  try {
    localStorage.setItem('low-battery-nickname', nickname)
  } catch {
    // Saving a nickname is optional.
  }
  document.querySelector('#score-status')!.textContent = 'SAVING…'
  void submitScore({
    nickname,
    mode: state.mode,
    score: Math.min(1000000, Math.max(0, Math.floor(state.bankedScore))),
    time_ms: Math.min(ROUND_SECONDS * 1000, Math.max(0, Math.round((ROUND_SECONDS - state.timeLeft) * 1000))),
  }, dailyDateIst).then((saved) => {
    if (formGeneration !== generation) return
    document.querySelector('#score-status')!.textContent = saved ? 'SAVED' : 'SAVED ON THIS DEVICE'
  })
})

document.querySelectorAll<HTMLButtonElement>('.place').forEach((button) => {
  button.addEventListener('click', () => {
    const level = levels.find((candidate) => candidate.id === button.dataset.level)
    if (!level) throw new Error(`Unknown place selected: ${button.dataset.level}`)
    selectedLevel = level
    queuedTwist = twistForCurrentMode()
    updateTwistCards(queuedTwist)
    generation++
    hostContextVersion++
    updateHostLog(gameMode === 'overstimulated' ? restoreHostAdaptation(level.id) : null)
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
  if (phase === 'intro' && (key === ' ' || key === 'spacebar')) {
    event.preventDefault()
    startGameplay()
    return
  }
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright'].includes(key)) {
    event.preventDefault()
    keys.add(key)
  }
  if (key === 'r' && !event.repeat) {
    if (phase === 'intro') startGameplay()
    else begin(false)
  }
  if (key === 'm' && !event.repeat) {
    const muted = audio.toggle()
    document.querySelector('#mute')!.textContent = muted ? 'SOUND OFF' : 'SOUND ON'
  }
  if ((key === 'e' || key === ' ') && !event.repeat) state.interactRequested = true
})
window.addEventListener('keyup', (event) => keys.delete(event.key.toLowerCase()))
window.addEventListener('blur', () => {
  keys.clear()
  touchKeys.clear()
})
document.addEventListener('visibilitychange', () => {
  keys.clear()
  touchKeys.clear()
  lastTime = performance.now()
  moodSignature = ''
  if (document.hidden) updateAudioMood(0, false, false)
})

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
  if (phase === 'intro' && !document.hidden) {
    introElapsed = Math.min(5.5, introElapsed + dt)
    if (introElapsed >= 5.5) startGameplay()
  }
  if (running && !document.hidden) {
    stepGame(state, dt, new Set([...keys, ...touchKeys]), audio)
    updateMomentMedallions()
    document.querySelector('#battery-fill')!.setAttribute('style', `width:${Math.max(0, state.battery)}%`)
    document.querySelector('#battery-value')!.textContent = `${Math.ceil(state.battery)}%`
    document.querySelector<HTMLElement>('#battery-icon-fill')!.style.height = `${Math.max(0, state.battery)}%`
    document.querySelector('#time')!.textContent = Math.min(60, Math.ceil(state.timeLeft)).toString()
    document.querySelector('#score')!.textContent = Math.floor(state.score).toLocaleString()
    document.querySelector('#multiplier')!.textContent = `${state.joyMultiplier.toFixed(1)}x`
    document.querySelector('#energy')!.textContent = `${state.roomEnergy} / 3`
    const faceEl = document.querySelector('#player-face')!
    const moodEl = document.querySelector('#player-mood')!
    if (state.quietZone) {
      faceEl.textContent = '😌'
      moodEl.textContent = 'RECHARGING'
    } else if (state.inVision || state.pitchActive || state.inAiTrap) {
      faceEl.textContent = '😰'
      moodEl.textContent = 'MASKING!'
    } else if (state.battery < 30) {
      faceEl.textContent = '😵‍💫'
      moodEl.textContent = 'LOW BATTERY'
    } else {
      faceEl.textContent = '🙂'
      moodEl.textContent = 'LOCKED IN'
    }
    updateAudioMood(state.roomEnergy, state.inVision || state.pitchActive || state.inAiTrap, Boolean(state.quietZone))
    if (state.status !== 'playing') endRun()
  }
  if (hostSpeechRemaining > 0 && !document.hidden) {
    hostSpeechRemaining = Math.max(0, hostSpeechRemaining - dt)
    positionHostSpeech()
    if (hostSpeechRemaining === 0) document.querySelector('#host-speech')!.classList.add('hidden')
  }
  renderGame(canvas, state, showHeatmap, showHeatmap
    ? hostAdaptations.get(state.level.id) ?? state.adaptation
    : null)
  if (phase === 'intro') renderIntro(canvas, state, introElapsed)
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
