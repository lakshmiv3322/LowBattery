import { GRID_HEIGHT, GRID_WIDTH, TILE_SIZE, WORLD_HEIGHT, WORLD_WIDTH, isSolidTile, tileCenter } from './levelSchema'
import type { GameState, Person } from './game'
import { isHazardActive } from './game'
import type { HostAdaptation } from '../shared/aiHost'

const COLORS = {
  mint: '#a5ffcf',
  red: '#ff6b85',
  gold: '#ffd48a',
  muted: '#d5d9ee',
}

type ThemeKind = 'wedding' | 'mixer' | 'fest'

type CharacterLook = {
  skin: string
  hair: string
  outfit: string
  accent: string
  style: 'saree' | 'kurta' | 'blazer' | 'hoodie'
  glasses?: boolean
  mustache?: boolean
  camera?: boolean
  lines: string[]
}

const CHARACTER_LOOKS: Record<string, CharacterLook> = {
  'AUNT LINDA': {
    skin: '#d99b78',
    hair: '#241b24',
    outfit: '#b8255f',
    accent: '#f7c948',
    style: 'saree',
    glasses: true,
    lines: ['BETA, PACKAGE KITNA HAI?', 'STILL SINGLE OR WHAT?', 'EAT MORE, YOU LOOK TIRED!'],
  },
  'UNCLE MARK': {
    skin: '#c98a63',
    hair: '#4a4a58',
    outfit: '#e6b86a',
    accent: '#8c3b2b',
    style: 'kurta',
    mustache: true,
    lines: ['MY SON IS AT GOOGLE!', 'WHAT IS YOUR 5-YEAR PLAN?', 'WHY SO QUIET TODAY?'],
  },
  'COUSIN JAY': {
    skin: '#e0a784',
    hair: '#1e1c26',
    outfit: '#3e7cb1',
    accent: '#f4d35e',
    style: 'kurta',
    lines: ['BRO, ONE SELFIE PLEASE!', 'COME DANCE ON STAGE!', 'WHY ARE YOU HIDING?'],
  },
  'PRODUCT LEAD': {
    skin: '#ecc2a6',
    hair: '#2d232e',
    outfit: '#3a506b',
    accent: '#5bc0be',
    style: 'blazer',
    glasses: true,
    lines: ['GOT A QUICK SEC TO SYNC?', 'HAVE YOU TRIED AI AGENTS?', 'LET’S CIRCLE BACK!'],
  },
  'FOUNDER': {
    skin: '#d1926c',
    hair: '#1a1a24',
    outfit: '#2b2d42',
    accent: '#f77f00',
    style: 'hoodie',
    lines: ['WE ARE DISRUPTING SAAS!', 'WANT TO HEAR MY PITCH?', 'LET’S GRAB COFFEE!'],
  },
  'RECRUITER': {
    skin: '#f0cbb1',
    hair: '#5c3328',
    outfit: '#6d3b47',
    accent: '#ffd166',
    style: 'blazer',
    lines: ['SCAN MY LINKEDIN QR!', 'TELL ME ABOUT YOURSELF!', 'ARE YOU OPEN TO WORK?'],
  },
  'SENIOR ARJUN': {
    skin: '#c88862',
    hair: '#1c1b22',
    outfit: '#457b9d',
    accent: '#a8dadc',
    style: 'hoodie',
    mustache: true,
    lines: ['PLACEMENT PREP DONE?', 'JOIN OUR CLUB BRO!', 'WHAT’S YOUR CGPA?'],
  },
  'CLUB LEAD RHEA': {
    skin: '#dfa583',
    hair: '#2b1926',
    outfit: '#9b5de5',
    accent: '#fee440',
    style: 'hoodie',
    glasses: true,
    lines: ['SIGN UP TO VOLUNTEER!', 'STAY FOR THE AFTERPARTY!', 'BRING 5 FRIENDS!'],
  },
  'KABIR (CAM)': {
    skin: '#d69772',
    hair: '#1d1d26',
    outfit: '#e76f51',
    accent: '#264653',
    style: 'hoodie',
    camera: true,
    lines: ['SMILE FOR THE REEL!', 'CANDID SHOT RIGHT NOW!', 'SAY HI TO THE VLOG!'],
  },
}

function getTheme(state: GameState): ThemeKind {
  const venue = `${state.level.id} ${state.level.venue}`.toLowerCase()
  if (venue.includes('fest') || venue.includes('campus')) return 'fest'
  if (venue.includes('mixer') || venue.includes('northstar') || venue.includes('innovation')) return 'mixer'
  return 'wedding'
}

function drawCone(ctx: CanvasRenderingContext2D, npc: Person, state: GameState) {
  const facing = Math.atan2(npc.facing.y, npc.facing.x)
  const halfAngle = Math.PI / 5.2 + state.roomEnergy * 0.035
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

function drawWeddingBackdrop(ctx: CanvasRenderingContext2D, elapsed: number) {
  // Festive crimson & gold carpet runner down the center
  ctx.fillStyle = 'rgba(155, 34, 58, 0.45)'
  ctx.fillRect(8 * TILE_SIZE, TILE_SIZE, 4 * TILE_SIZE, (GRID_HEIGHT - 2) * TILE_SIZE)
  ctx.strokeStyle = 'rgba(247, 201, 72, 0.5)'
  ctx.lineWidth = 2
  ctx.strokeRect(8 * TILE_SIZE + 4, TILE_SIZE + 4, 4 * TILE_SIZE - 8, (GRID_HEIGHT - 2) * TILE_SIZE - 8)

  // Marigold "SHUBH MANGAL" arch at top center
  const archX = 7.5 * TILE_SIZE
  const archW = 5 * TILE_SIZE
  ctx.fillStyle = '#d9480f'
  ctx.fillRect(archX, 12, 16, 40)
  ctx.fillRect(archX + archW - 16, 12, 16, 40)
  ctx.fillStyle = '#f59f00'
  for (let i = 0; i <= 14; i++) {
    const mx = archX + 8 + (i / 14) * (archW - 16)
    const my = 18 + Math.sin((i / 14) * Math.PI) * 8
    ctx.beginPath()
    ctx.arc(mx, my, i % 2 === 0 ? 7 : 5, 0, Math.PI * 2)
    ctx.fillStyle = i % 2 === 0 ? '#ff922b' : '#ffd43b'
    ctx.fill()
  }
  ctx.fillStyle = '#6b1426'
  ctx.fillRect(archX + 24, 24, archW - 48, 20)
  ctx.strokeStyle = '#ffd43b'
  ctx.lineWidth = 1.5
  ctx.strokeRect(archX + 24, 24, archW - 48, 20)
  ctx.fillStyle = '#fff3bf'
  ctx.font = '700 10px "DM Mono", monospace'
  ctx.textAlign = 'center'
  ctx.fillText('SHUBH MANGAL GATHERING', archX + archW / 2, 38)
  ctx.textAlign = 'left'

  // Twinkling fairy lights along top wall
  for (let x = 24; x < WORLD_WIDTH - 20; x += 36) {
    const glow = 0.55 + Math.sin(elapsed * 4 + x) * 0.35
    ctx.fillStyle = `rgba(255, 224, 130, ${glow})`
    ctx.beginPath()
    ctx.arc(x, 8, 3, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawMixerBackdrop(ctx: CanvasRenderingContext2D, elapsed: number) {
  // Warm lounge rug in center
  ctx.fillStyle = 'rgba(72, 92, 128, 0.28)'
  ctx.fillRect(6 * TILE_SIZE, 4 * TILE_SIZE, 8 * TILE_SIZE, 6 * TILE_SIZE)
  ctx.strokeStyle = 'rgba(255, 212, 138, 0.25)'
  ctx.lineWidth = 2
  ctx.strokeRect(6 * TILE_SIZE + 4, 4 * TILE_SIZE + 4, 8 * TILE_SIZE - 8, 6 * TILE_SIZE - 8)

  // Warm string lights along top wall
  for (let x = 28; x < WORLD_WIDTH - 20; x += 44) {
    const glow = 0.5 + Math.sin(elapsed * 3 + x * 0.5) * 0.3
    ctx.fillStyle = `rgba(255, 208, 138, ${glow})`
    ctx.beginPath()
    ctx.arc(x, 10, 3.5, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawFestBackdrop(ctx: CanvasRenderingContext2D, elapsed: number) {
  // Campus stone pathway cross
  ctx.fillStyle = 'rgba(186, 158, 118, 0.16)'
  ctx.fillRect(8 * TILE_SIZE, TILE_SIZE, 4 * TILE_SIZE, (GRID_HEIGHT - 2) * TILE_SIZE)
  ctx.fillRect(TILE_SIZE, 6 * TILE_SIZE, (GRID_WIDTH - 2) * TILE_SIZE, 2 * TILE_SIZE)

  // Colorful bunting flags along top wall
  const flagColors = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff']
  for (let i = 0; i < 24; i++) {
    const fx = 24 + i * 38
    const sway = Math.sin(elapsed * 2.5 + i) * 2
    ctx.fillStyle = flagColors[i % flagColors.length]
    ctx.beginPath()
    ctx.moveTo(fx, 6)
    ctx.lineTo(fx + 22, 6)
    ctx.lineTo(fx + 11 + sway, 22)
    ctx.closePath()
    ctx.fill()
  }
}

function drawFloor(ctx: CanvasRenderingContext2D, state: GameState) {
  const theme = getTheme(state)
  const floorA = theme === 'wedding' ? '#3a2229' : theme === 'fest' ? '#24362c' : '#232838'
  const floorB = theme === 'wedding' ? '#422830' : theme === 'fest' ? '#293e33' : '#282e40'
  const wallColor = theme === 'wedding' ? '#6b3b36' : theme === 'fest' ? '#3b4f44' : '#3a4259'

  ctx.fillStyle = floorA
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)

  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const px = x * TILE_SIZE
      const py = y * TILE_SIZE
      ctx.fillStyle = (x + y) % 2 ? floorA : floorB
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE)
      ctx.strokeStyle = 'rgba(255,240,220,.04)'
      ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE, TILE_SIZE)
    }
  }

  if (theme === 'wedding') drawWeddingBackdrop(ctx, state.elapsed)
  else if (theme === 'fest') drawFestBackdrop(ctx, state.elapsed)
  else drawMixerBackdrop(ctx, state.elapsed)

  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const px = x * TILE_SIZE
      const py = y * TILE_SIZE
      const tile = state.level.tiles[y][x]
      if (tile === '#') {
        ctx.fillStyle = wallColor
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE)
        ctx.fillStyle = 'rgba(255,235,205,.1)'
        ctx.fillRect(px, py, TILE_SIZE, 5)
      } else if (tile === 'T') {
        if (theme === 'wedding') {
          // Festive banquet table with marigold centerpiece
          ctx.fillStyle = 'rgba(0,0,0,.22)'
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 27, 22, 18, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#c92a2a'
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 24, 21, 17, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#fff3bf'
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 24, 15, 11, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#ff922b'
          ctx.beginPath()
          ctx.arc(px + 24, py + 24, 5, 0, Math.PI * 2)
          ctx.fill()
        } else if (theme === 'fest') {
          // Campus fest booth / stall table
          ctx.fillStyle = '#4a3525'
          ctx.fillRect(px + 6, py + 10, 36, 28)
          ctx.fillStyle = '#f4a261'
          ctx.fillRect(px + 8, py + 12, 32, 10)
          ctx.fillStyle = '#e9c46a'
          ctx.fillRect(px + 12, py + 25, 10, 8)
          ctx.fillStyle = '#2a9d8f'
          ctx.fillRect(px + 26, py + 25, 10, 8)
        } else {
          // Modern tech mixer table with laptop & coffee cup
          ctx.fillStyle = '#4a5568'
          ctx.fillRect(px + 8, py + 8, 32, 32)
          ctx.fillStyle = '#cbd5e1'
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 22, 19, 13, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#334155'
          ctx.fillRect(px + 16, py + 17, 12, 8)
          ctx.fillStyle = '#f8fafc'
          ctx.beginPath()
          ctx.arc(px + 33, py + 23, 3, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
  }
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

function drawNpc(ctx: CanvasRenderingContext2D, npc: Person, index: number, elapsed: number) {
  const look: CharacterLook = CHARACTER_LOOKS[npc.name] ?? {
    skin: '#d99b78',
    hair: '#241b24',
    outfit: '#ff879d',
    accent: '#ffd48a',
    style: 'kurta',
    lines: ['SO WHAT’S NEXT FOR YOU?'],
  }
  const bob = Math.sin(elapsed * 8 + index * 2) * 1.6
  const stride = Math.sin(elapsed * 8 + index * 2) * 3.5

  ctx.save()
  ctx.translate(npc.x, npc.y + bob)

  if (npc.aiModified) {
    ctx.strokeStyle = `rgba(255,176,112,${0.65 + (Math.sin(performance.now() / 170) + 1) * 0.16})`
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.ellipse(0, 7, 17, 26, 0, 0, Math.PI * 2)
    ctx.stroke()
    ctx.fillStyle = '#ffc18e'
    ctx.font = '700 8px "DM Mono", monospace'
    ctx.textAlign = 'center'
    ctx.fillText('AI HOST', 0, -25)
  }

  // Ground shadow
  ctx.fillStyle = 'rgba(0,0,0,.3)'
  ctx.beginPath()
  ctx.ellipse(0, 17 - bob, 12, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Animated legs
  ctx.fillStyle = '#222233'
  ctx.fillRect(-5, 13 + stride * 0.4, 4, 6)
  ctx.fillRect(1, 13 - stride * 0.4, 4, 6)

  // Outfit body
  ctx.fillStyle = look.outfit
  ctx.beginPath()
  ctx.roundRect(-9, -2, 18, 17, 4)
  ctx.fill()

  // Saree pallu / Blazer lapels / Kurta trim
  ctx.fillStyle = look.accent
  if (look.style === 'saree') {
    ctx.beginPath()
    ctx.moveTo(-9, -2)
    ctx.lineTo(9, 13)
    ctx.lineTo(9, 15)
    ctx.lineTo(-9, 3)
    ctx.closePath()
    ctx.fill()
  } else if (look.style === 'blazer') {
    ctx.fillRect(-2, -1, 4, 14)
  } else {
    ctx.fillRect(-2, -1, 4, 8)
  }

  // Swinging arms
  ctx.fillStyle = look.skin
  ctx.fillRect(-12, 0 - stride * 0.3, 3, 10)
  ctx.fillRect(9, 0 + stride * 0.3, 3, 10)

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
  if (npc.seesPlayer) {
    ctx.fillStyle = '#7a1c2e'
    ctx.beginPath()
    ctx.arc(eyeOffsetX, -4.2 + eyeOffsetY, 2, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()

  if (npc.seesPlayer) {
    const line = look.lines[Math.floor(elapsed / 1.8 + index) % look.lines.length]
    const boxWidth = Math.max(138, line.length * 6.2 + 16)
    ctx.fillStyle = 'rgba(20, 14, 28, .94)'
    ctx.beginPath()
    ctx.roundRect(npc.x - boxWidth / 2, npc.y - 46, boxWidth, 22, 6)
    ctx.fill()
    ctx.strokeStyle = '#ff9dad'
    ctx.lineWidth = 1.5
    ctx.stroke()
    ctx.fillStyle = '#ffe3e8'
    ctx.font = '700 8.5px "DM Mono", monospace'
    ctx.textAlign = 'center'
    ctx.fillText(line, npc.x, npc.y - 32)
    ctx.textAlign = 'left'
  } else {
    ctx.fillStyle = 'rgba(255, 245, 235, .85)'
    ctx.font = '700 7.5px "DM Mono", monospace'
    ctx.textAlign = 'center'
    ctx.fillText(npc.name, npc.x, npc.y + 30)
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
  const bob = state.stepDust > 0 ? Math.sin(state.elapsed * 14) * 1.4 : 0
  ctx.save()
  ctx.translate(state.player.x, state.player.y + bob)
  ctx.fillStyle = 'rgba(0,0,0,.32)'
  ctx.beginPath()
  ctx.ellipse(0, 15 - bob, 11, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  // Jacket / Hoodie
  ctx.fillStyle = '#38bdf8'
  ctx.beginPath()
  ctx.roundRect(-9, 1, 18, 17, 5)
  ctx.fill()
  // Headphones around neck
  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.arc(0, 2, 7, 0.15 * Math.PI, 0.85 * Math.PI)
  ctx.stroke()

  // Head
  ctx.fillStyle = '#e5b28a'
  ctx.beginPath()
  ctx.arc(0, -6, 7.5, 0, Math.PI * 2)
  ctx.fill()
  // Hair
  ctx.fillStyle = '#1e1b29'
  ctx.beginPath()
  ctx.arc(0, -8.5, 7.8, Math.PI, Math.PI * 2)
  ctx.fill()

  // Expressive eyes
  ctx.fillStyle = '#161622'
  ctx.beginPath()
  ctx.arc(-2.5, -6, state.inVision ? 1.5 : 1.1, 0, Math.PI * 2)
  ctx.arc(2.5, -6, state.inVision ? 1.5 : 1.1, 0, Math.PI * 2)
  ctx.fill()

  // Mouth: calm smile in quiet zone, tense line if low battery/spotted
  ctx.strokeStyle = '#4a2511'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  if (state.quietZone) {
    ctx.arc(0, -3.5, 2.2, 0.1 * Math.PI, 0.9 * Math.PI)
  } else if (state.inVision || state.battery < 30) {
    ctx.moveTo(-2, -2.5)
    ctx.lineTo(2, -2.5)
  } else {
    ctx.moveTo(-2, -3)
    ctx.lineTo(2, -3)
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
  state.npcs.forEach((npc, index) => drawNpc(ctx, npc, index, state.elapsed))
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
