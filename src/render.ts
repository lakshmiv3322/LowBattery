import { GRID_HEIGHT, GRID_WIDTH, TILE_SIZE, WORLD_HEIGHT, WORLD_WIDTH, isSolidTile, tileCenter } from './levelSchema'
import type { GameState, Person } from './game'
import { isHazardActive } from './game'

const COLORS = {
  floor: '#171a34',
  floorAlt: '#1a1d39',
  wall: '#343650',
  table: '#55516a',
  mint: '#a5ffcf',
  ink: '#111329',
  red: '#ff6b85',
  muted: '#aeb4cd',
}

function drawCone(ctx: CanvasRenderingContext2D, npc: Person, state: GameState) {
  const facing = Math.atan2(npc.facing.y, npc.facing.x)
  const halfAngle = Math.PI / 5.2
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
  gradient.addColorStop(0, 'rgba(255,107,133,.25)')
  gradient.addColorStop(1, 'rgba(255,107,133,.015)')
  ctx.fillStyle = gradient
  ctx.fill()
}

function drawFloor(ctx: CanvasRenderingContext2D, state: GameState) {
  ctx.fillStyle = COLORS.floor
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT)
  for (let y = 0; y < GRID_HEIGHT; y++) {
    for (let x = 0; x < GRID_WIDTH; x++) {
      const px = x * TILE_SIZE
      const py = y * TILE_SIZE
      ctx.fillStyle = (x + y) % 2 ? COLORS.floor : COLORS.floorAlt
      ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE)
      ctx.strokeStyle = 'rgba(220,224,255,.035)'
      ctx.strokeRect(px + 0.5, py + 0.5, TILE_SIZE, TILE_SIZE)

      const tile = state.level.tiles[y][x]
      if (tile === '#') {
        ctx.fillStyle = COLORS.wall
        ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE)
        ctx.fillStyle = 'rgba(255,255,255,.06)'
        ctx.fillRect(px, py, TILE_SIZE, 4)
      } else if (tile === 'T') {
        if (state.level.id === 'family-wedding') {
          ctx.fillStyle = '#6b5b69'
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 25, 22, 18, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#d7b6c4'
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 24, 17, 13, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#f2d8e2'
          ctx.fillRect(px + 22, py + 15, 4, 18)
        } else {
          ctx.fillStyle = '#596078'
          ctx.fillRect(px + 9, py + 9, 30, 30)
          ctx.fillStyle = '#b7c3d8'
          ctx.beginPath()
          ctx.ellipse(px + 24, py + 20, 19, 13, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#737e98'
          ctx.fillRect(px + 21, py + 32, 6, 8)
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
    ctx.fillStyle = 'rgba(165,255,207,.12)'
    ctx.fillRect(x, y, width, height)
    ctx.strokeStyle = 'rgba(165,255,207,.52)'
    ctx.setLineDash([6, 5])
    ctx.strokeRect(x + 3, y + 3, width - 6, height - 6)
    ctx.setLineDash([])
    ctx.fillStyle = COLORS.mint
    ctx.font = '500 10px "DM Mono", monospace'
    ctx.fillText(`QUIET / ${zone.name}`, x + 8, y + 15)
    if (state.quietZone === zone.name) {
      ctx.fillStyle = 'rgba(165,255,207,.09)'
      ctx.fillRect(x, y, width, height)
    }
  }
}

function drawExit(ctx: CanvasRenderingContext2D, state: GameState) {
  const center = tileCenter(state.level.exit)
  ctx.fillStyle = '#2c3049'
  ctx.fillRect(center.x - 15, center.y - 22, 30, 44)
  ctx.strokeStyle = state.exitNearby ? COLORS.mint : '#8992ab'
  ctx.lineWidth = 2
  ctx.strokeRect(center.x - 15, center.y - 22, 30, 44)
  ctx.fillStyle = state.exitNearby ? COLORS.mint : '#f1d59d'
  ctx.beginPath()
  ctx.arc(center.x + 8, center.y, 2, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = state.exitNearby ? COLORS.mint : COLORS.muted
  ctx.font = '500 9px "DM Mono", monospace'
  ctx.textAlign = 'center'
  ctx.fillText('QUIET EXIT', center.x, center.y + 32)
  ctx.textAlign = 'left'
}

function drawMoment(ctx: CanvasRenderingContext2D, moment: GameState['moments'][number], elapsed: number) {
  if (moment.collected) return
  const center = tileCenter(moment)
  const pulse = 1 + Math.sin(elapsed * 3 + moment.x) * 0.1
  ctx.save()
  ctx.translate(center.x, center.y)
  ctx.scale(pulse, pulse)
  ctx.fillStyle = moment.kind === 'memory' ? 'rgba(255,212,138,.18)' : 'rgba(165,255,207,.14)'
  ctx.beginPath()
  ctx.arc(0, 0, moment.kind === 'memory' ? 16 : 12, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = moment.kind === 'memory' ? '#ffd48a' : COLORS.mint
  ctx.lineWidth = 2
  ctx.beginPath()
  if (moment.kind === 'memory') {
    ctx.moveTo(0, -9); ctx.lineTo(8, 0); ctx.lineTo(0, 9); ctx.lineTo(-8, 0); ctx.closePath()
  } else {
    ctx.arc(0, 0, 6, 0, Math.PI * 2)
  }
  ctx.stroke()
  ctx.restore()
  ctx.fillStyle = moment.kind === 'memory' ? '#ffd48a' : '#d1ffe5'
  ctx.font = '500 8px "DM Mono", monospace'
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
    ctx.fillStyle = active ? 'rgba(255,107,133,.18)' : 'rgba(174,180,205,.035)'
    ctx.fillRect(x, y, width, height)
    ctx.strokeStyle = active ? 'rgba(255,107,133,.85)' : 'rgba(174,180,205,.23)'
    ctx.lineWidth = active ? 2 : 1
    ctx.setLineDash(active ? [] : [5, 6])
    ctx.strokeRect(x + 2, y + 2, width - 4, height - 4)
    ctx.setLineDash([])
    ctx.fillStyle = active ? '#ff9dad' : COLORS.muted
    ctx.font = '500 9px "DM Mono", monospace'
    ctx.fillText(`${hazard.name} / ${active ? 'LIVE' : 'OFF'}`, x + 8, y + 14)
  }
}

function drawNpc(ctx: CanvasRenderingContext2D, npc: Person) {
  ctx.save()
  ctx.translate(npc.x, npc.y)
  ctx.fillStyle = 'rgba(0,0,0,.24)'
  ctx.beginPath()
  ctx.ellipse(0, 16, 11, 5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ff879d'
  ctx.fillRect(-8, -1, 16, 18)
  ctx.fillStyle = '#f2c8b7'
  ctx.beginPath()
  ctx.arc(0, -7, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#30324b'
  ctx.beginPath()
  ctx.arc(0, -9, 7, Math.PI, Math.PI * 2)
  ctx.fill()
  ctx.restore()

  if (npc.seesPlayer) {
    ctx.fillStyle = 'rgba(13,15,32,.92)'
    ctx.fillRect(npc.x - 67, npc.y - 42, 134, 20)
    ctx.fillStyle = '#ffc2cc'
    ctx.font = '500 8px "DM Mono", monospace'
    ctx.textAlign = 'center'
    ctx.fillText('SO WHAT’S NEXT FOR YOU?', npc.x, npc.y - 29)
    ctx.textAlign = 'left'
  } else {
    ctx.fillStyle = 'rgba(226,230,249,.7)'
    ctx.font = '500 7px "DM Mono", monospace'
    ctx.textAlign = 'center'
    ctx.fillText(npc.name, npc.x, npc.y + 29)
    ctx.textAlign = 'left'
  }
}

function drawPlayer(ctx: CanvasRenderingContext2D, state: GameState) {
  ctx.save()
  ctx.translate(state.player.x, state.player.y)
  ctx.fillStyle = 'rgba(0,0,0,.3)'
  ctx.beginPath()
  ctx.ellipse(0, 14, 11, 5, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#dce5ff'
  ctx.beginPath()
  ctx.arc(0, -5, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#80d6e8'
  ctx.beginPath()
  ctx.roundRect(-9, 2, 18, 17, 5)
  ctx.fill()
  ctx.strokeStyle = state.battery < 30 ? COLORS.red : 'rgba(220,229,255,.65)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(0, 8, 17, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * state.battery) / 100)
  ctx.stroke()
  ctx.restore()
}

export function renderGame(canvas: HTMLCanvasElement, state: GameState) {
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
  for (const npc of state.npcs) drawNpc(ctx, npc)

  for (const particle of state.particles) {
    ctx.globalAlpha = Math.max(0, particle.life)
    ctx.fillStyle = particle.color
    ctx.beginPath()
    ctx.arc(particle.x, particle.y, 3, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  drawPlayer(ctx, state)

  ctx.fillStyle = 'rgba(9,10,22,.86)'
  ctx.fillRect(14, 12, 240, 26)
  ctx.fillStyle = COLORS.mint
  ctx.font = '500 10px "DM Mono", monospace'
  ctx.fillText(state.level.venue, 24, 29)
  if (state.exitNearby) {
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
