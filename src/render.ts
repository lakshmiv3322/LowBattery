import { GRID_HEIGHT, GRID_WIDTH, TILE_SIZE, WORLD_HEIGHT, WORLD_WIDTH, isSolidTile, tileCenter } from './levelSchema'
import type { GameState, Person, Vec } from './game'
import { isHazardActive } from './game'
import type { HostAdaptation } from '../shared/aiHost'

const COLORS = {
  mint: '#a5ffcf',
  red: '#ff6b85',
  gold: '#f5c542',
  muted: '#d5d9ee',
}

type ThemeKind = 'wedding' | 'mixer' | 'fest'

type CharacterLook = {
  skin: string
  hair: string
  outfit: string
  accent: string
  style: 'saree' | 'kurta' | 'sherwani' | 'blazer' | 'hoodie' | 'college'
  glasses?: boolean
  mustache?: boolean
  camera?: boolean
}

const CHARACTER_LOOKS: Record<string, CharacterLook> = {
  'AUNT LINDA': {
    skin: '#d99b78',
    hair: '#241b24',
    outfit: '#b8255f',
    accent: '#f7c948',
    style: 'saree',
    glasses: true,
  },
  'UNCLE MARK': {
    skin: '#c98a63',
    hair: '#4a4a58',
    outfit: '#e6b86a',
    accent: '#8c3b2b',
    style: 'sherwani',
    mustache: true,
  },
  'COUSIN JAY': {
    skin: '#e0a784',
    hair: '#1e1c26',
    outfit: '#3e7cb1',
    accent: '#f4d35e',
    style: 'kurta',
  },
  'PRODUCT LEAD': {
    skin: '#ecc2a6',
    hair: '#2d232e',
    outfit: '#3a506b',
    accent: '#5bc0be',
    style: 'blazer',
    glasses: true,
  },
  'FOUNDER': {
    skin: '#d1926c',
    hair: '#1a1a24',
    outfit: '#2b2d42',
    accent: '#f77f00',
    style: 'hoodie',
  },
  'RECRUITER': {
    skin: '#f0cbb1',
    hair: '#5c3328',
    outfit: '#6d3b47',
    accent: '#ffd166',
    style: 'blazer',
  },
  'SENIOR ARJUN': {
    skin: '#c88862',
    hair: '#1c1b22',
    outfit: '#457b9d',
    accent: '#a8dadc',
    style: 'college',
    mustache: true,
  },
  'CLUB LEAD RHEA': {
    skin: '#dfa583',
    hair: '#2b1926',
    outfit: '#9b5de5',
    accent: '#fee440',
    style: 'college',
    glasses: true,
  },
  'KABIR (CAM)': {
    skin: '#d69772',
    hair: '#1d1d26',
    outfit: '#e76f51',
    accent: '#264653',
    style: 'college',
    camera: true,
  },
}

const WEDDING_DISPLAY_NAMES: Record<string, string> = {
  'AUNT LINDA': 'SHARMA AUNTY',
  'UNCLE MARK': 'UNCLE JI',
  'COUSIN JAY': 'COUSIN RAHUL',
}
const GUEST_SPEECH = [
  'Beta, marriage when?',
  "What's your CGPA?",
  'Package kitna?',
  'One selfie!',
  "You've become so thin!",
]
type GuestBubble = { wasSeeing: boolean; expiresAt: number; line: string }
const guestBubbles = new WeakMap<Person, GuestBubble>()
let lastPlayerSample: { x: number; y: number; elapsed: number } | null = null

function guestSpeech(npc: Person, elapsed: number) {
  let bubble = guestBubbles.get(npc)
  if (!bubble) {
    bubble = { wasSeeing: false, expiresAt: 0, line: '' }
    guestBubbles.set(npc, bubble)
  }
  if (!npc.seesPlayer) {
    bubble.wasSeeing = false
    return null
  }
  if (!bubble.wasSeeing) {
    bubble.wasSeeing = true
    bubble.expiresAt = elapsed + 1.65
    bubble.line = GUEST_SPEECH[Math.floor(Math.random() * GUEST_SPEECH.length)]
  }
  return elapsed <= bubble.expiresAt ? bubble.line : null
}

function getTheme(state: GameState): ThemeKind {
  const venue = `${state.level.id} ${state.level.venue}`.toLowerCase()
  if (venue.includes('fest') || venue.includes('campus')) return 'fest'
  if (venue.includes('mixer') || venue.includes('northstar') || venue.includes('innovation')) return 'mixer'
  return 'wedding'
}

function drawCone(ctx: CanvasRenderingContext2D, npc: Person, state: GameState) {
  const facing = Math.atan2(npc.facing.y, npc.facing.x)
  const halfAngle = Math.PI / 5.2 + state.roomEnergy * 0.035 + (state.twist === 'gossip-aunty' ? 0.18 : 0)
  const range = TILE_SIZE * 5
  ctx.beginPath()
  ctx.moveTo(npc.x, npc.y)
  for (let i = 0; i <= 32; i++) {
    const angle = facing - halfAngle + (i / 32) * halfAngle * 2
    let distance = range
    for (let step = TILE_SIZE / 6; step < range; step += TILE_SIZE / 6) {
      const x = npc.x + Math.cos(angle) * step
      const y = npc.y + Math.sin(angle) * step
      if (isSolidTile(state.level, Math.floor(x / TILE_SIZE), Math.floor(y / TILE_SIZE))) {
        distance = step
        break
      }
    }
    ctx.lineTo(npc.x + Math.cos(angle) * distance, npc.y + Math.sin(angle) * distance)
  }
  ctx.closePath()
  const gradient = ctx.createRadialGradient(npc.x, npc.y, 4, npc.x, npc.y, range)
  gradient.addColorStop(0, npc.seesPlayer ? 'rgba(255,95,126,.38)' : 'rgba(255,156,112,.25)')
  gradient.addColorStop(1, 'rgba(255,156,112,.02)')
  ctx.fillStyle = gradient
  ctx.fill()
}

function drawArch(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, label: string, colors: [string, string, string]) {
  const pillarWidth = 19
  const height = 94
  ctx.save()
  ctx.shadowColor = 'rgba(57,30,27,.42)'
  ctx.shadowBlur = 18
  ctx.shadowOffsetY = 9
  ctx.fillStyle = colors[0]
  ctx.fillRect(x, y + 22, pillarWidth, height - 22)
  ctx.fillRect(x + width - pillarWidth, y + 22, pillarWidth, height - 22)
  ctx.beginPath()
  ctx.moveTo(x + 4, y + 31)
  ctx.lineTo(x + 4, y + 20)
  ctx.quadraticCurveTo(x + 4, y, x + width / 2, y)
  ctx.quadraticCurveTo(x + width - 4, y, x + width - 4, y + 20)
  ctx.lineTo(x + width - 4, y + 31)
  ctx.closePath()
  ctx.fill()
  ctx.shadowColor = 'transparent'
  ctx.shadowBlur = 0
  ctx.shadowOffsetY = 0

  const face = ctx.createLinearGradient(x, y, x, y + height)
  face.addColorStop(0, colors[1])
  face.addColorStop(1, colors[0])
  ctx.fillStyle = face
  ctx.fillRect(x + 5, y + 26, 9, height - 26)
  ctx.fillRect(x + width - 14, y + 26, 9, height - 26)
  ctx.fillStyle = colors[1]
  ctx.fillRect(x + 4, y + 20, width - 8, 11)
  ctx.fillStyle = colors[2]
  ctx.fillRect(x + 15, y + 35, width - 30, 30)
  ctx.strokeStyle = '#ffe39a'
  ctx.lineWidth = 2
  ctx.strokeRect(x + 15, y + 35, width - 30, 30)

  for (let i = 0; i < 7; i++) {
    const px = x + 17 + (width - 34) * i / 6
    ctx.fillStyle = i % 2 ? '#f5c542' : '#fff1be'
    ctx.beginPath()
    ctx.arc(px, y + 19 + Math.sin(i / 6 * Math.PI) * 5, 3.2, 0, Math.PI * 2)
    ctx.fill()
    if (i < 6) {
      ctx.strokeStyle = '#f6a04d'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(px, y + 25)
      ctx.quadraticCurveTo(px + 4, y + 35, px + 7, y + 41)
      ctx.stroke()
      for (let petal = 0; petal < 3; petal++) {
        ctx.fillStyle = petal % 2 ? '#ffc844' : '#ff8b38'
        ctx.beginPath()
        ctx.arc(px + 7, y + 38 + petal * 5, 2.5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
  ctx.fillStyle = '#fff5d5'
  ctx.font = '800 10px "DM Mono", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + width / 2, y + 50, width - 42)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  ctx.restore()
}

function drawTree(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, palm = false) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.fillStyle = 'rgba(66,39,28,.2)'
  ctx.beginPath()
  ctx.ellipse(2, 7, 33, 11, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#80523b'
  ctx.fillRect(-5, -31, 10, 39)
  ctx.fillStyle = '#bd8050'
  ctx.fillRect(-3, -31, 3, 37)
  if (palm) {
    ctx.strokeStyle = '#27764d'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    for (let i = 0; i < 9; i++) {
      const angle = -Math.PI + i * Math.PI / 8
      ctx.beginPath()
      ctx.moveTo(0, -31)
      ctx.quadraticCurveTo(Math.cos(angle) * 24, -45 + Math.sin(angle) * 9, Math.cos(angle) * 43, -30 + Math.sin(angle) * 26)
      ctx.stroke()
    }
    ctx.fillStyle = '#e9903d'
    for (let i = 0; i < 3; i++) {
      ctx.beginPath()
      ctx.arc((i - 1) * 5, -19, 3.5, 0, Math.PI * 2)
      ctx.fill()
    }
  } else {
    const leaves = ['#41754a', '#5c9654', '#78a85a', '#d97547', '#efad48']
    for (let i = 0; i < 11; i++) {
      const angle = i * 2.4
      const radius = 12 + (i % 3) * 7
      ctx.fillStyle = leaves[i % leaves.length]
      ctx.beginPath()
      ctx.ellipse(Math.cos(angle) * radius, -42 + Math.sin(angle) * radius * .62, 16, 12, angle * .35, 0, Math.PI * 2)
      ctx.fill()
    }
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.4
      const radius = 12 + (i % 3) * 7
      ctx.fillStyle = i % 2 ? '#ffb84c' : '#e65f4c'
      ctx.beginPath()
      ctx.arc(Math.cos(angle) * radius + (i % 2 ? 3 : -4), -44 + Math.sin(angle) * radius * .62, 2.4, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

function drawBystander(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, elapsed: number, index: number) {
  const sway = Math.sin(elapsed * 2 + index * 1.7) * 2
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(.72, .72)
  ctx.fillStyle = 'rgba(58,36,28,.22)'
  ctx.beginPath()
  ctx.ellipse(0, 14, 11, 4, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#493638'
  ctx.fillRect(-4, 8 + sway, 3, 8)
  ctx.fillRect(2, 8 - sway, 3, 8)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(-8, -4, 16, 14, 4)
  ctx.fill()
  ctx.fillStyle = '#d99b78'
  ctx.fillRect(-11, -3 - sway, 3, 10)
  ctx.fillRect(8, -3 + sway, 3, 10)
  ctx.fillStyle = '#2c2025'
  ctx.beginPath()
  ctx.arc(0, -11, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#e8b28a'
  ctx.beginPath()
  ctx.arc(0, -11, 5.3, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#34242a'
  ctx.beginPath()
  ctx.arc(0, -14, 5.5, Math.PI, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

function drawAmbience(ctx: CanvasRenderingContext2D, theme: ThemeKind, elapsed: number) {
  const colors = theme === 'wedding'
    ? ['#ffb43f', '#ff8e52', '#ffe28a']
    : theme === 'fest'
      ? ['#f35c7b', '#ffd447', '#63d2b0', '#8e83ff']
      : ['#ffd38a', '#fff1c1', '#f7a94b']
  for (let i = 0; i < 18; i++) {
    const phase = elapsed * (theme === 'mixer' ? .11 : .17) + i * 1.91
    const x = ((i * 181 + phase * 19) % (WORLD_WIDTH + 30)) - 15
    const y = ((i * 113 + phase * 12) % (WORLD_HEIGHT + 35)) - 18
    const size = 1.8 + (i % 3) * .8
    ctx.globalAlpha = .24 + (Math.sin(elapsed * 1.3 + i) + 1) * .18
    ctx.fillStyle = colors[i % colors.length]
    if (theme === 'mixer') {
      ctx.beginPath()
      ctx.arc(x, y, size * 2.4, 0, Math.PI * 2)
      ctx.fill()
    } else if (theme === 'wedding') {
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(Math.sin(elapsed + i) * .9)
      ctx.beginPath()
      ctx.ellipse(0, 0, size * .72, size * 1.5, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    } else {
      const flutter = Math.sin(elapsed * 4 + i) * 3
      ctx.beginPath()
      ctx.moveTo(x, y - size)
      ctx.lineTo(x + size + flutter, y)
      ctx.lineTo(x, y + size)
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1
}

function drawWeddingBackdrop(ctx: CanvasRenderingContext2D, elapsed: number) {
  ctx.fillStyle = '#aa835f'
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
  const carpet = ctx.createLinearGradient(0, TILE_SIZE, 0, WORLD_HEIGHT)
  carpet.addColorStop(0, '#9d2941')
  carpet.addColorStop(.52, '#7f1f3a')
  carpet.addColorStop(1, '#a33842')
  ctx.fillStyle = carpet
  ctx.fillRect(8 * TILE_SIZE, TILE_SIZE, 4 * TILE_SIZE, (GRID_HEIGHT - 2) * TILE_SIZE)
  ctx.fillStyle = 'rgba(255,211,113,.12)'
  for (let y = TILE_SIZE + 14; y < WORLD_HEIGHT - TILE_SIZE; y += 25) {
    ctx.fillRect(8 * TILE_SIZE + 10, y, 4 * TILE_SIZE - 20, 2)
  }
  ctx.strokeStyle = '#e8b952'
  ctx.lineWidth = 3
  ctx.strokeRect(8 * TILE_SIZE + 5, TILE_SIZE + 5, 4 * TILE_SIZE - 10, (GRID_HEIGHT - 2) * TILE_SIZE - 10)
  ctx.strokeStyle = 'rgba(255,230,167,.7)'
  ctx.lineWidth = 1
  ctx.strokeRect(8 * TILE_SIZE + 11, TILE_SIZE + 11, 4 * TILE_SIZE - 22, (GRID_HEIGHT - 2) * TILE_SIZE - 22)
  drawTree(ctx, 42, 172, 1.2)
  drawTree(ctx, WORLD_WIDTH - 40, 260, 1.12, true)
  drawTree(ctx, 32, WORLD_HEIGHT - 92, .92)
  drawArch(ctx, 7.35 * TILE_SIZE, 20, 5.3 * TILE_SIZE, 'SHUBH MANGAL', ['#a72f42', '#f7bc42', '#722340'])
  ctx.fillStyle = '#ffdb8d'
  ctx.font = '700 7px "DM Mono", monospace'
  ctx.textAlign = 'center'
  ctx.fillText('WEDDING CELEBRATION', WORLD_WIDTH / 2, 94)
  ctx.textAlign = 'left'
  for (let x = 20; x < WORLD_WIDTH; x += 38) {
    const glow = .38 + (Math.sin(elapsed * 3 + x) + 1) * .22
    ctx.fillStyle = `rgba(255,221,128,${glow})`
    ctx.beginPath()
    ctx.arc(x, 7, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
  // A curbside auto-rickshaw sits in the decorative edge strip.
  ctx.fillStyle = 'rgba(29,30,26,.3)'
  ctx.beginPath()
  ctx.ellipse(118, WORLD_HEIGHT - 17, 58, 9, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f3bb28'
  ctx.beginPath()
  ctx.moveTo(70, WORLD_HEIGHT - 40)
  ctx.lineTo(82, WORLD_HEIGHT - 62)
  ctx.lineTo(132, WORLD_HEIGHT - 62)
  ctx.lineTo(160, WORLD_HEIGHT - 40)
  ctx.lineTo(169, WORLD_HEIGHT - 20)
  ctx.lineTo(65, WORLD_HEIGHT - 20)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#202632'
  ctx.fillRect(91, WORLD_HEIGHT - 56, 35, 17)
  ctx.fillRect(129, WORLD_HEIGHT - 47, 22, 16)
  ctx.fillStyle = '#292a2a'
  ctx.beginPath()
  ctx.arc(88, WORLD_HEIGHT - 18, 8, 0, Math.PI * 2)
  ctx.arc(146, WORLD_HEIGHT - 18, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f8d55f'
  ctx.beginPath()
  ctx.arc(160, WORLD_HEIGHT - 31, 3, 0, Math.PI * 2)
  ctx.fill()
}

function drawMixerBackdrop(ctx: CanvasRenderingContext2D, elapsed: number) {
  ctx.fillStyle = '#a18d6d'
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
  const rug = ctx.createLinearGradient(0, 4 * TILE_SIZE, 0, 10 * TILE_SIZE)
  rug.addColorStop(0, '#617b75')
  rug.addColorStop(1, '#445e5d')
  ctx.fillStyle = rug
  ctx.fillRect(6 * TILE_SIZE, 4 * TILE_SIZE, 8 * TILE_SIZE, 6 * TILE_SIZE)
  ctx.strokeStyle = 'rgba(246,205,126,.66)'
  ctx.lineWidth = 3
  ctx.strokeRect(6 * TILE_SIZE + 6, 4 * TILE_SIZE + 6, 8 * TILE_SIZE - 12, 6 * TILE_SIZE - 12)
  ctx.strokeStyle = 'rgba(203,228,210,.35)'
  ctx.lineWidth = 1
  ctx.strokeRect(6 * TILE_SIZE + 12, 4 * TILE_SIZE + 12, 8 * TILE_SIZE - 24, 6 * TILE_SIZE - 24)

  for (let i = 0; i < 5; i++) {
    const x = 18 + i * 14
    ctx.fillStyle = i % 2 ? '#324d4a' : '#486158'
    ctx.fillRect(x, 90 + (i % 2) * 9, 9, 65)
    ctx.fillStyle = 'rgba(188,220,210,.34)'
    ctx.fillRect(x + 2, 93 + (i % 2) * 9, 5, 59)
  }
  drawTree(ctx, WORLD_WIDTH - 36, 152, .96, true)
  drawTree(ctx, WORLD_WIDTH - 42, WORLD_HEIGHT - 112, .9, true)
  drawArch(ctx, 7.55 * TILE_SIZE, 20, 4.9 * TILE_SIZE, 'TECH MIXER', ['#355766', '#f3bd55', '#203b51'])
  ctx.fillStyle = '#e8cc8d'
  ctx.font = '700 7px "DM Mono", monospace'
  ctx.textAlign = 'center'
  ctx.fillText('INNOVATION HUB · ROOFTOP', WORLD_WIDTH / 2, 94)
  ctx.textAlign = 'left'
  for (let x = 28; x < WORLD_WIDTH - 20; x += 44) {
    const glow = .42 + Math.sin(elapsed * 3 + x * .5) * .23
    ctx.fillStyle = `rgba(255,216,148,${glow})`
    ctx.beginPath()
    ctx.arc(x, 8, 3.5, 0, Math.PI * 2)
    ctx.fill()
  }
  const sunset = ctx.createRadialGradient(WORLD_WIDTH / 2, 0, 20, WORLD_WIDTH / 2, 90, WORLD_HEIGHT)
  sunset.addColorStop(0, 'rgba(255,215,143,.2)')
  sunset.addColorStop(1, 'rgba(255,195,120,0)')
  ctx.fillStyle = sunset
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
}

function drawFestBackdrop(ctx: CanvasRenderingContext2D, elapsed: number) {
  ctx.fillStyle = '#9b765b'
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
  const path = ctx.createLinearGradient(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
  path.addColorStop(0, 'rgba(255,222,159,.28)')
  path.addColorStop(1, 'rgba(255,194,132,.08)')
  ctx.fillStyle = path
  ctx.fillRect(8 * TILE_SIZE, TILE_SIZE, 4 * TILE_SIZE, (GRID_HEIGHT - 2) * TILE_SIZE)
  ctx.fillRect(TILE_SIZE, 6 * TILE_SIZE, (GRID_WIDTH - 2) * TILE_SIZE, 2 * TILE_SIZE)
  drawTree(ctx, 36, 184, 1.1)
  drawTree(ctx, WORLD_WIDTH - 37, 220, 1.05)
  drawArch(ctx, 7.55 * TILE_SIZE, 20, 4.9 * TILE_SIZE, 'CAMPUS FEST', ['#a94839', '#f4c548', '#702d4d'])
  ctx.fillStyle = '#fff0bd'
  ctx.font = '700 7px "DM Mono", monospace'
  ctx.textAlign = 'center'
  ctx.fillText('MUSIC · FOOD · FRIENDS', WORLD_WIDTH / 2, 94)
  ctx.textAlign = 'left'
  const flagColors = ['#ee6257', '#f5c542', '#53aa72', '#568dd8', '#bd68a0']
  ctx.strokeStyle = 'rgba(91,52,43,.56)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(18, 8)
  ctx.quadraticCurveTo(WORLD_WIDTH / 2, 37, WORLD_WIDTH - 18, 8)
  ctx.stroke()
  for (let i = 0; i < 25; i++) {
    const fx = 18 + i * 38
    const curve = 4 + Math.sin((fx / WORLD_WIDTH) * Math.PI) * 23
    const sway = Math.sin(elapsed * 2.5 + i) * 2
    ctx.fillStyle = flagColors[i % flagColors.length]
    ctx.beginPath()
    ctx.moveTo(fx, curve)
    ctx.lineTo(fx + 23, curve + 1)
    ctx.lineTo(fx + 11 + sway, curve + 17)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = 'rgba(255,238,197,.55)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
}

function drawFloor(ctx: CanvasRenderingContext2D, state: GameState) {
  const theme = getTheme(state)
  const floorA = theme === 'wedding' ? '#d6ad7d' : theme === 'fest' ? '#c39a71' : '#bd9f77'
  const floorB = theme === 'wedding' ? '#c99e70' : theme === 'fest' ? '#b98f69' : '#b19069'
  const wallColor = theme === 'wedding' ? '#b97854' : theme === 'fest' ? '#994f3d' : '#4a6263'

  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const px = x * TILE_SIZE
      const py = y * TILE_SIZE
      ctx.fillStyle = (x + y) % 2 ? floorA : floorB
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE)
      ctx.strokeStyle = 'rgba(255,246,218,.12)'
      ctx.strokeRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2)
      ctx.fillStyle = 'rgba(92,59,43,.035)'
      ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, 2)
    }
  }

  if (theme === 'wedding') drawWeddingBackdrop(ctx, state.elapsed)
  else if (theme === 'fest') drawFestBackdrop(ctx, state.elapsed)
  else drawMixerBackdrop(ctx, state.elapsed)

  const wallGradient = ctx.createLinearGradient(0, 0, TILE_SIZE, TILE_SIZE)
  wallGradient.addColorStop(0, theme === 'mixer' ? '#648180' : theme === 'fest' ? '#bf7655' : '#d3925d')
  wallGradient.addColorStop(1, wallColor)
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const px = x * TILE_SIZE
      const py = y * TILE_SIZE
      const tile = state.level.tiles[y][x]
      if (tile === '#') {
        ctx.fillStyle = 'rgba(53,34,30,.28)'
        ctx.fillRect(px + 3, py + 7, TILE_SIZE, TILE_SIZE - 2)
        ctx.fillStyle = wallColor
        ctx.fillRect(px + 4, py + 7, TILE_SIZE - 4, TILE_SIZE - 7)
        ctx.fillStyle = wallGradient
        ctx.fillRect(px, py, TILE_SIZE - 5, TILE_SIZE - 8)
        ctx.fillStyle = 'rgba(255,233,177,.52)'
        ctx.fillRect(px + 2, py + 2, TILE_SIZE - 9, 4)
        ctx.fillStyle = 'rgba(74,43,35,.23)'
        ctx.fillRect(px + TILE_SIZE - 10, py + 5, 4, TILE_SIZE - 13)
        ctx.fillStyle = 'rgba(255,238,202,.13)'
        ctx.fillRect(px + 7, py + 11, TILE_SIZE - 19, 2)
        if (theme === 'mixer') {
          ctx.fillStyle = 'rgba(210,240,220,.24)'
          ctx.fillRect(px + 8, py + 12, TILE_SIZE - 19, TILE_SIZE - 22)
          ctx.fillStyle = 'rgba(255,234,184,.35)'
          ctx.fillRect(px + 8, py + 12, 2, TILE_SIZE - 22)
        } else if (y === 0 || y === GRID_HEIGHT - 1 || x === 0 || x === GRID_WIDTH - 1) {
          ctx.fillStyle = theme === 'fest' ? 'rgba(91,39,34,.2)' : 'rgba(130,61,44,.16)'
          for (let seam = 0; seam < 3; seam++) ctx.fillRect(px + 5, py + 13 + seam * 13, TILE_SIZE - 16, 1)
        }
      } else if (tile === 'T') {
        ctx.fillStyle = 'rgba(63,39,30,.28)'
        ctx.beginPath()
        ctx.ellipse(px + 25, py + 39, 21, 7, 0, 0, Math.PI * 2)
        ctx.fill()
        if (theme === 'wedding') {
          ctx.fillStyle = '#744032'
          ctx.fillRect(px + 10, py + 24, 4, 16)
          ctx.fillRect(px + 34, py + 24, 4, 16)
          ctx.fillStyle = '#a52e43'
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 21, 21, 14, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#efc34d'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 21, 16, 9, 0, 0, Math.PI * 2)
          ctx.stroke()
          ctx.fillStyle = '#fff0c2'
          ctx.beginPath()
          ctx.arc(px + 24, py + 19, 5, 0, Math.PI * 2)
          ctx.fill()
          for (let petal = 0; petal < 6; petal++) {
            const angle = petal * Math.PI / 3
            ctx.fillStyle = petal % 2 ? '#f3b63c' : '#ed7740'
            ctx.beginPath()
            ctx.arc(px + 24 + Math.cos(angle) * 6, py + 19 + Math.sin(angle) * 5, 2.5, 0, Math.PI * 2)
            ctx.fill()
          }
        } else if (theme === 'fest') {
          ctx.fillStyle = '#704030'
          ctx.fillRect(px + 10, py + 25, 4, 14)
          ctx.fillRect(px + 34, py + 25, 4, 14)
          ctx.fillStyle = '#6b3d2c'
          ctx.fillRect(px + 6, py + 14, 36, 17)
          ctx.fillStyle = '#ed7651'
          ctx.fillRect(px + 5, py + 9, 38, 9)
          ctx.fillStyle = '#ffd26a'
          ctx.fillRect(px + 9, py + 11, 30, 2)
          ctx.fillStyle = '#f0d17a'
          ctx.fillRect(px + 11, py + 23, 10, 7)
          ctx.fillStyle = '#8bc29a'
          ctx.fillRect(px + 26, py + 23, 10, 7)
          ctx.fillStyle = '#fff0ca'
          ctx.beginPath()
          ctx.arc(px + 24, py + 23, 3, 0, Math.PI * 2)
          ctx.fill()
        } else {
          ctx.fillStyle = '#574331'
          ctx.fillRect(px + 10, py + 25, 4, 15)
          ctx.fillRect(px + 34, py + 25, 4, 15)
          ctx.fillStyle = '#735942'
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 22, 21, 14, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#ddb879'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 19, 17, 10, 0, 0, Math.PI * 2)
          ctx.stroke()
          ctx.fillStyle = '#273b42'
          ctx.fillRect(px + 14, py + 13, 14, 9)
          ctx.fillStyle = '#89c4c0'
          ctx.fillRect(px + 16, py + 14, 10, 6)
          ctx.fillStyle = '#f6edd8'
          ctx.beginPath()
          ctx.arc(px + 34, py + 18, 4, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = '#f6edd8'
          ctx.lineWidth = 1.5
          ctx.beginPath()
          ctx.arc(px + 38, py + 18, 2, -Math.PI / 2, Math.PI / 2)
          ctx.stroke()
        }
      }
    }
  }

  if (theme === 'wedding') {
    const bystanders = [[18, 220, '#4f9d83'], [WORLD_WIDTH - 17, 255, '#b95c69'], [19, 330, '#6456a7'], [WORLD_WIDTH - 18, 373, '#5d8672'], [18, 446, '#d58a45'], [WORLD_WIDTH - 18, 477, '#b95858'], [18, 548, '#4b8279'], [WORLD_WIDTH - 18, 586, '#7b5ca3'], [64, 631, '#ce8843'], [WORLD_WIDTH - 66, 631, '#cc6a62']]
    bystanders.forEach(([x, y, color], index) => drawBystander(ctx, Number(x), Number(y), String(color), state.elapsed, index))
  } else if (theme === 'fest') {
    const bystanders = [[17, 218, '#e78c43'], [WORLD_WIDTH - 18, 257, '#5980bf'], [18, 330, '#a45aa0'], [WORLD_WIDTH - 16, 379, '#599c74'], [18, 448, '#dc6954'], [WORLD_WIDTH - 17, 480, '#d2a744'], [18, 550, '#558ac0'], [WORLD_WIDTH - 18, 589, '#9d5a91'], [65, 631, '#d48247'], [WORLD_WIDTH - 64, 631, '#64a379']]
    bystanders.forEach(([x, y, color], index) => drawBystander(ctx, Number(x), Number(y), String(color), state.elapsed, index))
  } else {
    const bystanders = [[18, 218, '#538e92'], [WORLD_WIDTH - 17, 258, '#cf9760'], [20, 330, '#6d7f9e'], [WORLD_WIDTH - 20, 378, '#a76b75'], [18, 447, '#5d9f82'], [WORLD_WIDTH - 17, 481, '#6688a0'], [18, 550, '#a76b75'], [WORLD_WIDTH - 19, 589, '#629478'], [65, 631, '#c58a53'], [WORLD_WIDTH - 66, 631, '#68849a']]
    bystanders.forEach(([x, y, color], index) => drawBystander(ctx, Number(x), Number(y), String(color), state.elapsed, index))
  }
  drawAmbience(ctx, theme, state.elapsed)
}

function drawQuietZones(ctx: CanvasRenderingContext2D, state: GameState) {
  for (const zone of state.level.quietZones) {
    const x = zone.x * TILE_SIZE
    const y = zone.y * TILE_SIZE
    const width = zone.w * TILE_SIZE
    const height = zone.h * TILE_SIZE
    const active = state.quietZone === zone.name
    ctx.fillStyle = active ? 'rgba(165,255,207,.24)' : 'rgba(165,255,207,.13)'
    ctx.fillRect(x, y, width, height)
    ctx.strokeStyle = active ? '#a5ffcf' : 'rgba(165,255,207,.55)'
    ctx.lineWidth = active ? 2.5 : 1.5
    ctx.setLineDash([6, 5])
    ctx.strokeRect(x + 3, y + 3, width - 6, height - 6)
    ctx.setLineDash([])
    ctx.fillStyle = COLORS.mint
    ctx.font = '700 10px "DM Mono", monospace'
    ctx.fillText(`QUIET · ${zone.name}`, x + 8, y + 16)
    ctx.fillStyle = 'rgba(215, 255, 234, 0.78)'
    ctx.font = '500 8px "DM Mono", monospace'
    ctx.fillText('RECHARGE + HIDE', x + 8, y + 29)
  }
}

function drawExit(ctx: CanvasRenderingContext2D, state: GameState) {
  const center = tileCenter(state.level.exit)
  ctx.fillStyle = state.exitNearby ? '#1d4d3e' : '#2c3049'
  ctx.fillRect(center.x - 16, center.y - 22, 32, 44)
  ctx.strokeStyle = state.exitNearby ? COLORS.mint : '#ffd48a'
  ctx.lineWidth = 2.5
  ctx.strokeRect(center.x - 16, center.y - 22, 32, 44)
  ctx.fillStyle = state.exitNearby ? COLORS.mint : '#ffd48a'
  ctx.beginPath()
  ctx.arc(center.x + 8, center.y, 2.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = state.exitNearby ? COLORS.mint : '#fff3bf'
  ctx.font = '700 9px "DM Mono", monospace'
  ctx.textAlign = 'center'
  ctx.fillText('QUIET EXIT', center.x, center.y + 33)
  ctx.textAlign = 'left'
}

function drawMoment(ctx: CanvasRenderingContext2D, moment: GameState['moments'][number], elapsed: number) {
  if (moment.collected) return
  const center = tileCenter(moment)
  const pulse = 1 + Math.sin(elapsed * 3.5 + moment.x) * 0.1
  ctx.save()
  ctx.translate(center.x, center.y)
  ctx.scale(pulse, pulse)
  ctx.fillStyle = moment.kind === 'memory' ? 'rgba(255,212,138,.25)' : 'rgba(165,255,207,.2)'
  ctx.beginPath()
  ctx.arc(0, 0, moment.kind === 'memory' ? 17 : 13, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = moment.kind === 'memory' ? '#ffd48a' : COLORS.mint
  ctx.lineWidth = 2
  ctx.beginPath()
  if (moment.kind === 'memory') {
    ctx.moveTo(0, -10); ctx.lineTo(9, 0); ctx.lineTo(0, 10); ctx.lineTo(-9, 0); ctx.closePath()
  } else {
    // Heart-like warm badge
    ctx.arc(-3.5, -2, 4, 0, Math.PI * 2)
    ctx.arc(3.5, -2, 4, 0, Math.PI * 2)
    ctx.moveTo(-7, 0); ctx.lineTo(0, 8); ctx.lineTo(7, 0)
  }
  ctx.stroke()
  ctx.restore()
  ctx.fillStyle = moment.kind === 'memory' ? '#ffd48a' : '#d8ffea'
  ctx.font = '700 8px "DM Mono", monospace'
  ctx.textAlign = 'center'
  ctx.fillText(moment.name, center.x, center.y + 25)
  ctx.textAlign = 'left'
}

function drawHazards(ctx: CanvasRenderingContext2D, state: GameState) {
  for (const hazard of state.level.hazards) {
    const active = isHazardActive(hazard, state.elapsed)
    const x = hazard.x * TILE_SIZE
    const y = hazard.y * TILE_SIZE
    const width = hazard.w * TILE_SIZE
    const height = hazard.h * TILE_SIZE
    ctx.fillStyle = active ? 'rgba(255,107,133,.24)' : 'rgba(255,235,215,.05)'
    ctx.fillRect(x, y, width, height)
    ctx.strokeStyle = active ? 'rgba(255,107,133,.9)' : 'rgba(255,235,215,.26)'
    ctx.lineWidth = active ? 2.5 : 1
    ctx.setLineDash(active ? [] : [5, 6])
    ctx.strokeRect(x + 2, y + 2, width - 4, height - 4)
    ctx.setLineDash([])
    ctx.fillStyle = active ? '#ffb3c0' : COLORS.muted
    ctx.font = '700 9px "DM Mono", monospace'
    ctx.fillText(`${hazard.name} · ${active ? 'LOUD' : 'CALM'}`, x + 8, y + 15)
  }
}

function drawNpc(ctx: CanvasRenderingContext2D, npc: Person, index: number, elapsed: number, twist: GameState['twist']) {
  const look: CharacterLook = CHARACTER_LOOKS[npc.name] ?? {
    skin: '#d99b78',
    hair: '#241b24',
    outfit: '#ff879d',
    accent: '#ffd48a',
    style: 'kurta',
  }
  const walkFrame = Math.floor(elapsed * 5 + index) % 2
  const bob = walkFrame ? 1 : -0.5
  const stride = walkFrame ? 3.5 : -3.5
  const gesture = npc.seesPlayer ? Math.sin(elapsed * 5 + index) * 2 : 0

  ctx.save()
  ctx.translate(npc.x, npc.y + bob)
  ctx.scale(1.5, 1.5)

  if (twist === 'photographer' && index === 0) {
    ctx.fillStyle = '#28324b'
    ctx.fillRect(10, -17, 10, 7)
    ctx.fillStyle = '#f5c542'
    ctx.fillRect(12, -19, 4, 2)
    ctx.fillStyle = '#8edfff'
    ctx.beginPath()
    ctx.arc(17, -13.5, 2, 0, Math.PI * 2)
    ctx.fill()
  }

  if (npc.aiModified) {
    ctx.strokeStyle = `rgba(255,193,89,${0.65 + (Math.sin(performance.now() / 170) + 1) * 0.16})`
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.ellipse(0, 6, 18, 27, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#fff0bd'
    ctx.font = '800 8px "DM Mono", monospace'
    ctx.textAlign = 'center'
    ctx.fillText('✦ HOST', 0, -28)
  }

  // Ground shadow
  ctx.fillStyle = 'rgba(61,38,31,.32)'
  ctx.beginPath()
  ctx.ellipse(1, 18 - bob, 14, 6, 0, 0, Math.PI * 2)
  ctx.fill()

  // Animated legs
  ctx.fillStyle = '#493b3a'
  ctx.fillRect(-5, 13 + stride * 0.4, 4, 7)
  ctx.fillRect(1, 13 - stride * 0.4, 4, 7)
  ctx.fillStyle = '#f0d7b4'
  ctx.fillRect(-6, 19 + stride * 0.4, 6, 2)
  ctx.fillRect(1, 19 - stride * 0.4, 6, 2)

  // Outfit body
  ctx.fillStyle = '#713d3c'
  ctx.beginPath()
  ctx.roundRect(-10, -3, 20, 19, 5)
  ctx.fill()
  ctx.fillStyle = look.outfit
  ctx.beginPath()
  ctx.roundRect(-8, -3, 16, 17, 4)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,241,199,.24)'
  ctx.fillRect(-6, -1, 3, 10)

  // Saree pallu / Blazer lapels / Kurta trim
  ctx.fillStyle = look.accent
  if (look.style === 'saree') {
    ctx.beginPath()
    ctx.moveTo(-8, -2)
    ctx.lineTo(8, 11)
    ctx.lineTo(8, 15)
    ctx.lineTo(-8, 4)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#fff0b3'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(-7, 2)
    ctx.lineTo(7, 13)
    ctx.stroke()
  } else if (look.style === 'blazer') {
    ctx.fillRect(-2, -1, 4, 14)
    ctx.fillStyle = '#fff1cb'
    ctx.beginPath()
    ctx.moveTo(-6, -1)
    ctx.lineTo(-2, 5)
    ctx.lineTo(-4, 9)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(6, -1)
    ctx.lineTo(2, 5)
    ctx.lineTo(4, 9)
    ctx.closePath()
    ctx.fill()
  } else if (look.style === 'sherwani') {
    ctx.fillRect(-2, -1, 4, 12)
    ctx.fillStyle = '#f8db82'
    for (let button = 0; button < 3; button++) {
      ctx.beginPath()
      ctx.arc(0, 2 + button * 4, 1, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.strokeStyle = '#f8db82'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(-7, 12)
    ctx.lineTo(7, 12)
    ctx.stroke()
  } else if (look.style === 'college') {
    ctx.fillStyle = '#fff1cb'
    ctx.beginPath()
    ctx.moveTo(-6, -2)
    ctx.lineTo(-2, 4)
    ctx.lineTo(-4, 10)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(6, -2)
    ctx.lineTo(2, 4)
    ctx.lineTo(4, 10)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = look.accent
    ctx.fillRect(-7, 9, 14, 2)
  } else {
    ctx.fillRect(-2, -1, 4, 9)
    ctx.fillStyle = 'rgba(255,239,193,.8)'
    ctx.fillRect(-6, 10, 12, 1)
  }

  // Swinging arms
  ctx.fillStyle = look.skin
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-9, 1)
  ctx.lineTo(-13, npc.seesPlayer ? -8 + gesture : 8 - stride * .3)
  ctx.lineTo(-12, npc.seesPlayer ? -15 + gesture : 12 - stride * .3)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(9, 1)
  ctx.lineTo(13, npc.seesPlayer ? -7 - gesture : 8 + stride * .3)
  ctx.lineTo(12, npc.seesPlayer ? -14 - gesture : 12 + stride * .3)
  ctx.stroke()
  ctx.fillStyle = look.skin
  ctx.beginPath()
  ctx.arc(-12, npc.seesPlayer ? -15 + gesture : 12 - stride * .3, 2.5, 0, Math.PI * 2)
  ctx.arc(12, npc.seesPlayer ? -14 - gesture : 12 + stride * .3, 2.5, 0, Math.PI * 2)
  ctx.fill()

  // Camera prop for Kabir
  if (look.camera) {
    ctx.fillStyle = '#1f2937'
    ctx.fillRect(-4, 4, 8, 6)
    ctx.fillStyle = '#93c5fd'
    ctx.beginPath()
    ctx.arc(0, 7, 2, 0, Math.PI * 2)
    ctx.fill()
  }

  // Head
  ctx.fillStyle = look.skin
  ctx.beginPath()
  ctx.arc(0, -8, 7.5, 0, Math.PI * 2)
  ctx.fill()

  // Hair
  ctx.fillStyle = look.hair
  ctx.beginPath()
  ctx.arc(0, -10.5, 7.8, Math.PI, Math.PI * 2)
  ctx.fill()
  if (look.style === 'saree') {
    ctx.beginPath()
    ctx.arc(-6, -9, 3.2, 0, Math.PI * 2)
    ctx.fill()
  }

  // Eyes looking toward facing vector
  const eyeOffsetX = Math.max(-2, Math.min(2, npc.facing.x * 2))
  const eyeOffsetY = Math.max(-1.5, Math.min(1.5, npc.facing.y * 1.5))
  ctx.fillStyle = '#161622'
  ctx.beginPath()
  ctx.arc(-2.4 + eyeOffsetX, -8 + eyeOffsetY, npc.seesPlayer ? 1.5 : 1.1, 0, Math.PI * 2)
  ctx.arc(2.4 + eyeOffsetX, -8 + eyeOffsetY, npc.seesPlayer ? 1.5 : 1.1, 0, Math.PI * 2)
  ctx.fill()

  // Glasses
  if (look.glasses) {
    ctx.strokeStyle = '#ffd48a'
    ctx.lineWidth = 1
    ctx.strokeRect(-5 + eyeOffsetX, -10 + eyeOffsetY, 4, 3.5)
    ctx.strokeRect(1 + eyeOffsetX, -10 + eyeOffsetY, 4, 3.5)
  }

  // Mustache or talking mouth
  if (look.mustache) {
    ctx.fillStyle = look.hair
    ctx.fillRect(-3 + eyeOffsetX, -5.5 + eyeOffsetY, 6, 1.5)
  }
  if (!npc.seesPlayer) {
    ctx.strokeStyle = '#7b352f'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(0, -4, 2, .15 * Math.PI, .85 * Math.PI)
    ctx.stroke()
  }
  if (npc.seesPlayer) {
    ctx.fillStyle = '#7a1c2e'
    ctx.beginPath()
    ctx.arc(eyeOffsetX, -4.2 + eyeOffsetY, 2, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()

  const displayName = WEDDING_DISPLAY_NAMES[npc.name] ?? npc.name
  const line = guestSpeech(npc, elapsed)
  if (line) {
    const boxWidth = Math.min(230, Math.max(138, line.length * 7 + 24))
    const boxX = Math.max(6, Math.min(WORLD_WIDTH - boxWidth - 6, npc.x - boxWidth / 2))
    const boxY = Math.max(6, Math.min(WORLD_HEIGHT - 38, npc.y - 82))
    ctx.save()
    ctx.shadowColor = 'rgba(49,31,37,.36)'
    ctx.shadowBlur = 9
    ctx.shadowOffsetY = 4
    const bubble = ctx.createLinearGradient(boxX, boxY, boxX, boxY + 31)
    bubble.addColorStop(0, '#fff5db')
    bubble.addColorStop(1, '#f4dfbb')
    ctx.fillStyle = bubble
    ctx.beginPath()
    ctx.roundRect(boxX, boxY, boxWidth, 31, 7)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.strokeStyle = '#d66c61'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(npc.x - 6, boxY + 30)
    ctx.lineTo(npc.x + 1, boxY + 38)
    ctx.lineTo(npc.x + 5, boxY + 30)
    ctx.closePath()
    ctx.fillStyle = '#f4dfbb'
    ctx.fill()
    ctx.strokeStyle = '#d66c61'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(npc.x - 6, boxY + 30)
    ctx.lineTo(npc.x + 1, boxY + 38)
    ctx.lineTo(npc.x + 5, boxY + 30)
    ctx.stroke()
    ctx.fillStyle = '#482e36'
    ctx.font = '700 10px "Courier New", monospace'
    ctx.textAlign = 'center'
    ctx.fillText(line, boxX + boxWidth / 2, boxY + 20, boxWidth - 12)
    ctx.textAlign = 'left'
    ctx.restore()
  } else {
    ctx.fillStyle = 'rgba(57,42,37,.8)'
    ctx.font = '800 7px "DM Mono", monospace'
    ctx.textAlign = 'center'
    ctx.fillText(displayName, npc.x, npc.y + 38)
    ctx.textAlign = 'left'
  }
}

function drawAiTraps(ctx: CanvasRenderingContext2D, traps: [number, number][]) {
  for (const [x, y] of traps) {
    const pulse = 0.55 + (Math.sin(performance.now() / 210 + x + y) + 1) * 0.2
    const px = x * TILE_SIZE
    const py = y * TILE_SIZE
    ctx.fillStyle = `rgba(255,104,151,${pulse * 0.24})`
    ctx.fillRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6)
    ctx.strokeStyle = `rgba(255,171,134,${pulse})`
    ctx.lineWidth = 2
    ctx.strokeRect(px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6)
    ctx.fillStyle = '#ffd2bd'
    ctx.font = '700 7px "DM Mono", monospace'
    ctx.textAlign = 'center'
    ctx.fillText('ICEBREAKER', px + TILE_SIZE / 2, py + TILE_SIZE - 5)
    ctx.textAlign = 'left'
  }
}

function drawHeatmap(ctx: CanvasRenderingContext2D, state: GameState, preview: HostAdaptation | null) {
  const maximum = Math.max(1, ...state.telemetry.pathHeatmap.flat())
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const count = state.telemetry.pathHeatmap[y][x]
      if (!count) continue
      const intensity = Math.min(0.7, 0.12 + (count / maximum) * 0.58)
      ctx.fillStyle = `rgba(94,206,255,${intensity})`
      ctx.fillRect(x * TILE_SIZE + 2, y * TILE_SIZE + 2, TILE_SIZE - 4, TILE_SIZE - 4)
    }
  }
  ctx.fillStyle = 'rgba(9,10,22,.86)'
  ctx.fillRect(WORLD_WIDTH - 282, 12, 268, 28)
  ctx.fillStyle = '#8edfff'
  ctx.font = '500 9px "DM Mono", monospace'
  ctx.textAlign = 'right'
  ctx.fillText('BLUE = YOUR PATH  ·  AMBER/PINK = HOST', WORLD_WIDTH - 22, 30)
  ctx.textAlign = 'left'
  if (preview) {
    ctx.strokeStyle = 'rgba(255,176,112,.9)'
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    for (const route of preview.npcs) {
      const waypoints = route.waypoints
      ctx.beginPath()
      waypoints.forEach(([x, y], index) => {
        const center = tileCenter({ x, y })
        if (index === 0) ctx.moveTo(center.x, center.y)
        else ctx.lineTo(center.x, center.y)
      })
      if (waypoints.length) {
        const first = tileCenter({ x: waypoints[0][0], y: waypoints[0][1] })
        ctx.lineTo(first.x, first.y)
      }
      ctx.stroke()
    }
    ctx.setLineDash([])
    drawAiTraps(ctx, preview.traps)
  } else {
    drawAiTraps(ctx, state.aiTraps)
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, state: GameState) {
  const previous = lastPlayerSample
  const walking = Boolean(previous
    && state.elapsed >= previous.elapsed
    && Math.hypot(state.player.x - previous.x, state.player.y - previous.y) > 0.1)
  lastPlayerSample = { x: state.player.x, y: state.player.y, elapsed: state.elapsed }
  const walkFrame = walking ? Math.floor(state.elapsed * 8) % 2 : 0
  const bob = walking ? (walkFrame ? 1 : -0.5) : 0
  const stride = walking ? (walkFrame ? 2.5 : -2.5) : 0
  ctx.save()
  ctx.translate(state.player.x, state.player.y + bob)
  ctx.scale(1.5, 1.5)
  ctx.fillStyle = 'rgba(61,38,31,.33)'
  ctx.beginPath()
  ctx.ellipse(1, 17 - bob, 13, 6, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#493b3a'
  ctx.fillRect(-5, 14 + stride * .35, 4, 7)
  ctx.fillRect(1, 14 - stride * .35, 4, 7)
  ctx.fillStyle = '#e6d3b8'
  ctx.fillRect(-6, 20 + stride * .35, 6, 2)
  ctx.fillRect(1, 20 - stride * .35, 6, 2)

  // Warm layered jacket / hoodie.
  ctx.fillStyle = '#183a59'
  ctx.beginPath()
  ctx.roundRect(-10, 0, 20, 18, 5)
  ctx.fill()
  ctx.fillStyle = '#45a7bf'
  ctx.beginPath()
  ctx.roundRect(-7, 1, 14, 14, 4)
  ctx.fill()
  ctx.fillStyle = '#f5c542'
  ctx.fillRect(-1, 2, 2, 11)
  ctx.fillStyle = 'rgba(237,249,223,.36)'
  ctx.fillRect(-5, 3, 2, 8)
  // Headphones around neck
  ctx.strokeStyle = '#273047'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.arc(0, 1, 7, 0.15 * Math.PI, 0.85 * Math.PI)
  ctx.stroke()
  ctx.fillStyle = '#f0bd83'
  ctx.beginPath()
  ctx.arc(-11, 5 + stride * .25, 3, 0, Math.PI * 2)
  ctx.arc(11, 5 - stride * .25, 3, 0, Math.PI * 2)
  ctx.fill()

  // Head
  ctx.fillStyle = '#e8b88e'
  ctx.beginPath()
  ctx.arc(0, -7, 8, 0, Math.PI * 2)
  ctx.fill()
  // Hair
  ctx.fillStyle = '#252333'
  ctx.beginPath()
  ctx.arc(0, -9.5, 8.2, Math.PI, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#403445'
  ctx.beginPath()
  ctx.ellipse(-3, -11, 3, 2, -.4, 0, Math.PI * 2)
  ctx.fill()

  // Expressive eyes
  ctx.fillStyle = '#161622'
  ctx.beginPath()
  ctx.arc(-2.5, -7, state.inVision ? 1.5 : 1.1, 0, Math.PI * 2)
  ctx.arc(2.5, -7, state.inVision ? 1.5 : 1.1, 0, Math.PI * 2)
  ctx.fill()

  // Mouth: calm smile in quiet zone, tense line if low battery/spotted
  ctx.strokeStyle = '#4a2511'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  if (state.quietZone) {
    ctx.arc(0, -4.5, 2.2, 0.1 * Math.PI, 0.9 * Math.PI)
  } else if (state.inVision || state.battery < 30) {
    ctx.moveTo(-2, -3.5)
    ctx.lineTo(2, -3.5)
  } else {
    ctx.moveTo(-2, -4)
    ctx.lineTo(2, -4)
  }
  ctx.stroke()

  // Social battery ring around player
  ctx.strokeStyle = state.battery < 30 ? COLORS.red : state.quietZone ? COLORS.mint : 'rgba(220,229,255,.75)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 8, 18, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * state.battery) / 100)
  ctx.stroke()
  ctx.restore()
}

function drawPowerCut(ctx: CanvasRenderingContext2D, player: Vec) {
  const darkness = ctx.createRadialGradient(player.x, player.y, 52, player.x, player.y, WORLD_WIDTH * 0.82)
  darkness.addColorStop(0, 'rgba(8,12,29,0)')
  darkness.addColorStop(.18, 'rgba(8,12,29,.48)')
  darkness.addColorStop(1, 'rgba(8,12,29,.94)')
  ctx.fillStyle = darkness
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
}

function drawIntroPerson(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, elapsed: number, index: number, scale = 1, laptop = false) {
  const wave = Math.sin(elapsed * 7 + index * 1.8)
  const step = Math.floor(elapsed * 5 + index) % 2
  ctx.save()
  ctx.translate(x, y + Math.sin(elapsed * 3 + index) * 2)
  ctx.scale(scale, scale)
  ctx.fillStyle = 'rgba(63,39,29,.28)'
  ctx.beginPath()
  ctx.ellipse(0, 16, 13, 5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#493b3a'
  ctx.fillRect(-5, 11 + (step ? 2 : -2), 4, 9)
  ctx.fillRect(1, 11 - (step ? 2 : -2), 4, 9)
  ctx.fillStyle = '#f1d8b8'
  ctx.fillRect(-6, 19 + (step ? 2 : -2), 6, 2)
  ctx.fillRect(1, 19 - (step ? 2 : -2), 6, 2)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.roundRect(-9, -4, 18, 18, 5)
  ctx.fill()
  ctx.fillStyle = '#f5c542'
  ctx.fillRect(-6, 6, 12, 2)
  ctx.strokeStyle = '#d99b78'
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-8, -1)
  ctx.lineTo(-14, -8 + wave * 2)
  ctx.lineTo(-16, -16 + wave * 3)
  ctx.moveTo(8, -1)
  ctx.lineTo(13, -9 - wave * 2)
  ctx.lineTo(15, -16 - wave * 3)
  ctx.stroke()
  ctx.fillStyle = '#d99b78'
  ctx.beginPath()
  ctx.arc(0, -13, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#2c2025'
  ctx.beginPath()
  ctx.arc(0, -16, 8, Math.PI, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#201c27'
  ctx.beginPath()
  ctx.arc(-2.5, -13, 1, 0, Math.PI * 2)
  ctx.arc(2.5, -13, 1, 0, Math.PI * 2)
  ctx.fill()
  if (laptop) {
    ctx.fillStyle = '#344654'
    ctx.fillRect(8, 0, 15, 10)
    ctx.fillStyle = '#8ed6d0'
    ctx.fillRect(10, 2, 11, 6)
    ctx.fillStyle = '#e2c89b'
    ctx.fillRect(6, 10, 20, 2)
  }
  ctx.restore()
}

function drawIntroHorse(ctx: CanvasRenderingContext2D, x: number, y: number, elapsed: number) {
  const bob = Math.sin(elapsed * 5) * 2
  ctx.save()
  ctx.translate(x, y + bob)
  ctx.fillStyle = 'rgba(58,38,33,.25)'
  ctx.beginPath()
  ctx.ellipse(0, 14 - bob, 43, 9, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f9f1dc'
  ctx.beginPath()
  ctx.ellipse(0, -4, 35, 18, -.04, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#fffaf0'
  ctx.beginPath()
  ctx.ellipse(31, -15, 11, 14, -.25, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(36, -26)
  ctx.lineTo(40, -36)
  ctx.lineTo(43, -25)
  ctx.moveTo(25, -27)
  ctx.lineTo(24, -37)
  ctx.lineTo(31, -26)
  ctx.fill()
  ctx.fillStyle = '#503c37'
  ctx.beginPath()
  ctx.arc(35, -17, 1.6, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#886d5a'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(-22, 7)
  ctx.lineTo(-24, 21 + bob)
  ctx.moveTo(-9, 8)
  ctx.lineTo(-8, 21 - bob)
  ctx.moveTo(13, 7)
  ctx.lineTo(16, 21 + bob)
  ctx.moveTo(25, -2)
  ctx.lineTo(28, 17 - bob)
  ctx.stroke()
  ctx.strokeStyle = '#b88e68'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(-31, -10)
  ctx.quadraticCurveTo(-47, -5, -43, 7)
  ctx.stroke()
  ctx.fillStyle = '#a22c45'
  ctx.fillRect(-15, -19, 40, 4)
  ctx.fillStyle = '#f5c542'
  ctx.fillRect(-12, -20, 3, 5)
  ctx.fillRect(15, -20, 3, 5)
  // Groom seated beneath the ceremonial umbrella.
  ctx.fillStyle = '#973c60'
  ctx.fillRect(-3, -45, 17, 29)
  ctx.fillStyle = '#f4c656'
  ctx.fillRect(2, -44, 4, 26)
  ctx.fillStyle = '#d69a72'
  ctx.beginPath()
  ctx.arc(5, -51, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#f2d36e'
  ctx.beginPath()
  ctx.moveTo(-22, -50)
  ctx.quadraticCurveTo(4, -82, 31, -50)
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = '#a82e47'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(5, -50)
  ctx.lineTo(5, -85)
  ctx.stroke()
  ctx.fillStyle = '#c34350'
  ctx.beginPath()
  ctx.arc(5, -87, 30, Math.PI, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#f5c542'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(5, -87, 30, Math.PI, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

function drawIntroVehicle(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, kind: 'auto' | 'car') {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = 'rgba(56,35,27,.3)'
  ctx.beginPath()
  ctx.ellipse(0, 10, kind === 'auto' ? 65 : 56, 10, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = color
  if (kind === 'auto') {
    ctx.beginPath()
    ctx.moveTo(-53, 0)
    ctx.lineTo(-39, -29)
    ctx.lineTo(20, -29)
    ctx.lineTo(55, -1)
    ctx.lineTo(60, 9)
    ctx.lineTo(-58, 9)
    ctx.closePath()
    ctx.fill()
  } else {
    ctx.beginPath()
    ctx.moveTo(-51, 1)
    ctx.lineTo(-35, -20)
    ctx.lineTo(24, -20)
    ctx.lineTo(49, -2)
    ctx.lineTo(55, 9)
    ctx.lineTo(-55, 9)
    ctx.closePath()
    ctx.fill()
  }
  ctx.fillStyle = kind === 'auto' ? '#293746' : '#90c6a0'
  ctx.fillRect(-29, -24, 45, 19)
  ctx.fillRect(20, -18, 22, 14)
  ctx.fillStyle = '#26262a'
  ctx.beginPath()
  ctx.arc(-34, 9, 9, 0, Math.PI * 2)
  ctx.arc(37, 9, 9, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#d5c9a7'
  ctx.beginPath()
  ctx.arc(-34, 9, 4, 0, Math.PI * 2)
  ctx.arc(37, 9, 4, 0, Math.PI * 2)
  ctx.fill()
  if (kind === 'auto') {
    ctx.fillStyle = '#25282b'
    ctx.fillRect(-55, -4, 8, 8)
    ctx.fillStyle = '#f5df79'
    ctx.fillRect(49, -2, 6, 5)
  }
  ctx.restore()
}

export function renderIntro(canvas: HTMLCanvasElement, state: GameState, elapsed: number) {
  const ctx = canvas.getContext('2d')!
  const scaleX = canvas.width / WORLD_WIDTH
  const scaleY = canvas.height / WORLD_HEIGHT
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0)
  ctx.save()
  ctx.globalAlpha = Math.max(0, Math.min(1, (5.5 - elapsed) / .5))
  const theme = getTheme(state)
  const sky = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT)
  sky.addColorStop(0, theme === 'mixer' ? '#edba78' : '#efab73')
  sky.addColorStop(.52, theme === 'fest' ? '#f5cf90' : '#f9d49a')
  sky.addColorStop(1, '#c98858')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)

  const parallax = Math.sin(elapsed * .55) * 5
  const leftColor = theme === 'wedding' ? '#62867a' : theme === 'fest' ? '#9a5245' : '#567475'
  const rightColor = theme === 'wedding' ? '#bb8066' : theme === 'fest' ? '#a85648' : '#698280'
  ctx.fillStyle = leftColor
  ctx.beginPath()
  ctx.moveTo(0, 0); ctx.lineTo(245 + parallax, 0); ctx.lineTo(245 + parallax, 410); ctx.lineTo(0, 475); ctx.closePath(); ctx.fill()
  ctx.fillStyle = rightColor
  ctx.beginPath()
  ctx.moveTo(WORLD_WIDTH, 0); ctx.lineTo(710 - parallax, 0); ctx.lineTo(710 - parallax, 410); ctx.lineTo(WORLD_WIDTH, 475); ctx.closePath(); ctx.fill()
  for (let row = 0; row < 5; row++) {
    for (let column = 0; column < 3; column++) {
      ctx.fillStyle = theme === 'mixer' ? 'rgba(202,239,222,.38)' : 'rgba(255,222,171,.32)'
      ctx.fillRect(22 + column * 65 + parallax * .4, 38 + row * 67, 35, 39)
      ctx.fillRect(748 + column * 65 - parallax * .4, 38 + row * 67, 35, 39)
    }
  }
  ctx.fillStyle = '#b57a51'
  ctx.beginPath()
  ctx.moveTo(0, 414); ctx.lineTo(WORLD_WIDTH, 414); ctx.lineTo(WORLD_WIDTH, WORLD_HEIGHT); ctx.lineTo(0, WORLD_HEIGHT); ctx.closePath(); ctx.fill()
  ctx.fillStyle = 'rgba(255,232,186,.28)'
  ctx.beginPath()
  ctx.moveTo(340, 414); ctx.lineTo(620, 414); ctx.lineTo(850, WORLD_HEIGHT); ctx.lineTo(90, WORLD_HEIGHT); ctx.closePath(); ctx.fill()

  drawTree(ctx, 55 + parallax, 386, 1.23)
  drawTree(ctx, WORLD_WIDTH - 58 - parallax, 390, 1.15, theme === 'wedding' || theme === 'mixer')
  drawArch(ctx, 6.9 * TILE_SIZE, 104, 6.2 * TILE_SIZE, theme === 'wedding' ? 'SHUBH MANGAL WEDDINGS' : theme === 'fest' ? 'CAMPUS FEST' : 'NORTHSTAR TECH MIXER',
    theme === 'wedding' ? ['#a72f42', '#f7bc42', '#722340'] : theme === 'fest' ? ['#a94839', '#f4c548', '#702d4d'] : ['#355766', '#f3bd55', '#203b51'])

  if (theme === 'fest') {
    const flags = ['#e95157', '#f5c542', '#58a878', '#658ed0', '#bd68a0']
    ctx.strokeStyle = '#64443d'
    ctx.beginPath(); ctx.moveTo(40, 70); ctx.quadraticCurveTo(WORLD_WIDTH / 2, 116, WORLD_WIDTH - 40, 70); ctx.stroke()
    for (let i = 0; i < 21; i++) {
      const x = 42 + i * 44
      const y = 70 + Math.sin(x / WORLD_WIDTH * Math.PI) * 35
      const sway = Math.sin(elapsed * 3 + i) * 3
      ctx.fillStyle = flags[i % flags.length]
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 24, y + 1); ctx.lineTo(x + 12 + sway, y + 22); ctx.closePath(); ctx.fill()
    }
  }

  if (theme === 'wedding') drawIntroHorse(ctx, 490, 378, elapsed)
  if (theme === 'mixer') {
    ctx.fillStyle = '#68452f'
    ctx.fillRect(86, 374, 92, 48)
    ctx.fillStyle = '#e2a247'
    ctx.fillRect(80, 366, 104, 13)
    ctx.fillStyle = '#fff0c8'
    ctx.font = '700 8px "Courier New", monospace'
    ctx.textAlign = 'center'
    ctx.fillText('COFFEE', 132, 390)
    ctx.fillStyle = '#564335'
    ctx.fillRect(105, 398, 10, 15)
    ctx.fillRect(151, 398, 10, 15)
    ctx.fillStyle = '#263d47'
    ctx.fillRect(110, 367, 12, 10)
    ctx.fillRect(137, 367, 12, 10)
  }

  const crowdColors = theme === 'wedding'
    ? ['#c24162', '#378c80', '#edaa3e', '#6656a8', '#bd5360', '#39777b', '#a769b5', '#d2873c', '#348c69', '#e57d50']
    : theme === 'fest'
      ? ['#e87643', '#568bc4', '#a34fa4', '#3f9c7d', '#dbb83d', '#e26469', '#4b83ad', '#bd5d85', '#dd8b3f', '#55a875']
      : ['#578991', '#d59a50', '#667fa2', '#a36175', '#458e78', '#d07e49', '#4e86a2', '#aa698b', '#d3ac51', '#568f70']
  for (let i = 0; i < 10; i++) {
    const x = 205 + i * 60
    const y = 433 + Math.sin(i * 2 + elapsed * 1.5) * 4
    drawIntroPerson(ctx, x, y, crowdColors[i], elapsed, i, .9 + (i % 3) * .06, theme === 'mixer' && [2, 5, 8].includes(i))
  }

  if (theme === 'wedding') {
    drawIntroVehicle(ctx, 89, 602, '#efb92f', 'auto')
    drawIntroVehicle(ctx, 865, 594, '#55a96c', 'car')
  } else if (theme === 'fest') {
    drawIntroVehicle(ctx, 89, 602, '#e3a23d', 'auto')
    drawIntroVehicle(ctx, 865, 594, '#497aaf', 'car')
  } else {
    drawIntroVehicle(ctx, 89, 602, '#d3a05a', 'auto')
    drawIntroVehicle(ctx, 865, 594, '#728a82', 'car')
  }

  const approach = Math.max(0, Math.min(1, (elapsed - .45) / 3.7))
  const eased = approach * approach * (3 - 2 * approach)
  const heroX = 124 + eased * 250
  drawIntroPerson(ctx, heroX, 540, '#38a8bf', elapsed, 12, 1.55)
  if (theme === 'wedding') {
    const sweat = Math.max(0, Math.min(1, (elapsed - .7) / 4.1))
    for (let i = 0; i < 2; i++) {
      const dropY = 500 - sweat * 14 + Math.sin(elapsed * 6 + i * Math.PI) * 2
      ctx.fillStyle = 'rgba(116,204,226,.9)'
      ctx.beginPath()
      ctx.ellipse(heroX + (i ? 12 : -13), dropY, 2.2, 4, .3, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  const bubbleText = theme === 'wedding'
    ? 'ARRE BETA! COME MEET EVERYONE!'
    : theme === 'fest'
      ? 'BRO! JOIN OUR CLUB + PLACEMENT PREP!'
      : 'GOT 5 MINS FOR MY AI PITCH?!'
  const bubbleWidth = theme === 'fest' ? 390 : 354
  const bubbleX = (WORLD_WIDTH - bubbleWidth) / 2
  const bubbleY = 226
  ctx.fillStyle = 'rgba(61,41,43,.2)'
  ctx.beginPath(); ctx.roundRect(bubbleX + 3, bubbleY + 5, bubbleWidth, 39, 10); ctx.fill()
  ctx.fillStyle = '#fff2d5'
  ctx.beginPath(); ctx.roundRect(bubbleX, bubbleY, bubbleWidth, 39, 10); ctx.fill()
  ctx.strokeStyle = '#d66c61'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.fillStyle = '#4d3440'
  ctx.font = '800 13px "Courier New", monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(bubbleText, WORLD_WIDTH / 2, bubbleY + 20, bubbleWidth - 20)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'

  const battery = theme === 'wedding' ? Math.round(100 - 8 * Math.max(0, Math.min(1, (elapsed - .5) / 4.6))) : 100
  ctx.fillStyle = 'rgba(27,35,71,.94)'
  ctx.beginPath(); ctx.roundRect(24, 22, 210, 54, 8); ctx.fill()
  ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 2; ctx.stroke()
  ctx.fillStyle = '#f5dc8e'
  ctx.font = '700 9px "Courier New", monospace'
  ctx.fillText('SOCIAL BATTERY', 38, 42)
  ctx.fillStyle = '#f9efd6'
  ctx.fillRect(39, 51, 145, 10)
  ctx.fillStyle = '#efb94f'
  ctx.fillRect(41, 53, 141 * battery / 100, 6)
  ctx.fillStyle = '#fff3d4'
  ctx.font = '800 12px "Courier New", monospace'
  ctx.fillText(`${battery}%`, 190, 60)

  ctx.fillStyle = 'rgba(27,35,71,.8)'
  ctx.fillRect(0, WORLD_HEIGHT - 25, WORLD_WIDTH, 25)
  ctx.fillStyle = '#fff1cb'
  ctx.font = '700 9px "Courier New", monospace'
  ctx.textAlign = 'center'
  ctx.fillText(theme === 'wedding' ? 'THE GRAND BALLROOM · FAMILY WEDDING' : theme === 'fest' ? 'SUNSET CAMPUS QUAD · COLLEGE FEST' : 'NORTHSTAR INNOVATION HUB · TECH MIXER', WORLD_WIDTH / 2, WORLD_HEIGHT - 9)
  ctx.textAlign = 'left'
  ctx.restore()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}

export function renderGame(
  canvas: HTMLCanvasElement,
  state: GameState,
  showHeatmap = false,
  heatmapPreview: HostAdaptation | null = null,
) {
  const ctx = canvas.getContext('2d')!
  const scaleX = canvas.width / WORLD_WIDTH
  const scaleY = canvas.height / WORLD_HEIGHT
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0)
  ctx.clearRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
  ctx.save()
  if (state.shake > 0) ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake)

  drawFloor(ctx, state)
  drawQuietZones(ctx, state)
  drawHazards(ctx, state)
  for (const npc of state.npcs) drawCone(ctx, npc, state)
  drawExit(ctx, state)
  for (const moment of state.moments) drawMoment(ctx, moment, state.elapsed)
  state.npcs.forEach((npc, index) => drawNpc(ctx, npc, index, state.elapsed, state.twist))
  drawAiTraps(ctx, state.aiTraps)

  for (const particle of state.particles) {
    ctx.globalAlpha = Math.max(0, particle.life)
    ctx.fillStyle = particle.color
    if (particle.effect === 'dust') {
      ctx.beginPath()
      ctx.ellipse(particle.x, particle.y, 2 + particle.life * 3, 1.5 + particle.life * 2, 0, 0, Math.PI * 2)
      ctx.fill()
    } else {
      const size = 2 + particle.life * 2
      ctx.beginPath()
      ctx.moveTo(particle.x, particle.y - size * 2)
      ctx.lineTo(particle.x + size * 0.45, particle.y - size * 0.45)
      ctx.lineTo(particle.x + size * 2, particle.y)
      ctx.lineTo(particle.x + size * 0.45, particle.y + size * 0.45)
      ctx.lineTo(particle.x, particle.y + size * 2)
      ctx.lineTo(particle.x - size * 0.45, particle.y + size * 0.45)
      ctx.lineTo(particle.x - size * 2, particle.y)
      ctx.lineTo(particle.x - size * 0.45, particle.y - size * 0.45)
      ctx.closePath()
      ctx.fill()
    }
  }
  ctx.globalAlpha = 1
  drawPlayer(ctx, state)

  if (showHeatmap) drawHeatmap(ctx, state, heatmapPreview)

  if (state.quietZone) {
    ctx.strokeStyle = `rgba(165,255,207,${0.22 + (Math.sin(state.quietPulse * 5) + 1) * 0.14})`
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.arc(state.player.x, state.player.y + 6, 25 + Math.sin(state.quietPulse * 5) * 4, 0, Math.PI * 2)
    ctx.stroke()
  }

  if (state.battery < 25) {
    const urgency = (25 - state.battery) / 25
    const vignette = ctx.createRadialGradient(state.player.x, state.player.y, 100, state.player.x, state.player.y, WORLD_WIDTH * 0.78)
    vignette.addColorStop(0, `rgba(25,7,22,${0.04 + urgency * 0.08})`)
    vignette.addColorStop(1, `rgba(9,3,14,${0.2 + urgency * 0.48})`)
    ctx.fillStyle = vignette
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
  }

  if (state.twist === 'power-cut') drawPowerCut(ctx, state.player)

  if (state.nearMissTimer > 0) {
    const rise = (1.25 - state.nearMissTimer) * 20
    ctx.globalAlpha = Math.min(1, state.nearMissTimer * 2)
    ctx.textAlign = 'center'
    ctx.font = '700 17px "DM Mono", monospace'
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(17,19,41,.85)'
    ctx.strokeText('+250 BOUNDARY HELD!', state.player.x, state.player.y - 36 - rise)
    ctx.fillStyle = COLORS.mint
    ctx.fillText('+250 BOUNDARY HELD!', state.player.x, state.player.y - 36 - rise)
    ctx.textAlign = 'left'
    ctx.globalAlpha = 1
  }

  ctx.fillStyle = 'rgba(15, 12, 24, .88)'
  ctx.fillRect(14, 12, 250, 26)
  ctx.fillStyle = COLORS.gold
  ctx.font = '700 10px "DM Mono", monospace'
  ctx.fillText(state.level.venue, 24, 29)
  if (state.inAiTrap) {
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ffc18e'
    ctx.fillText(state.adaptation?.taunt ?? 'Awkward icebreaker: so, what do you do?', WORLD_WIDTH / 2, WORLD_HEIGHT - 18)
    ctx.textAlign = 'left'
  } else if (state.exitNearby) {
    ctx.textAlign = 'center'
    ctx.fillStyle = COLORS.mint
    ctx.fillText('E / TAP  ·  LEAVE WITH YOUR BOUNDARIES', WORLD_WIDTH / 2, WORLD_HEIGHT - 18)
    ctx.textAlign = 'left'
  } else if (state.quietZone) {
    ctx.textAlign = 'center'
    ctx.fillStyle = COLORS.mint
    ctx.fillText(`${state.quietZone}  ·  BATTERY RECHARGING`, WORLD_WIDTH / 2, WORLD_HEIGHT - 18)
    ctx.textAlign = 'left'
  } else if (state.inVision) {
    ctx.textAlign = 'center'
    ctx.fillStyle = '#ff9dad'
    ctx.fillText('YOU’RE BEING PULLED INTO SMALL TALK', WORLD_WIDTH / 2, WORLD_HEIGHT - 18)
    ctx.textAlign = 'left'
  }
  ctx.restore()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
}
