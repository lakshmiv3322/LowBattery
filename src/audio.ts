export class AudioSystem {
  private context: AudioContext | null = null
  private muted = false

  start() {
    if (!this.context) this.context = new AudioContext()
    if (this.context.state === 'suspended') void this.context.resume()
  }

  toggle() {
    this.muted = !this.muted
    return this.muted
  }

  play(name: 'tap' | 'connect' | 'hurt' | 'end') {
    if (this.muted) return
    this.start()
    if (!this.context) return
    const ctx = this.context
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    const now = ctx.currentTime
    const notes = {
      tap: [260, 180, 0.05],
      connect: [420, 760, 0.18],
      hurt: [130, 90, 0.12],
      end: [220, 55, 0.35],
    } as const
    const [from, to, duration] = notes[name]
    oscillator.type = name === 'connect' ? 'sine' : 'triangle'
    oscillator.frequency.setValueAtTime(from, now)
    oscillator.frequency.exponentialRampToValueAtTime(to, now + duration)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(gain).connect(ctx.destination)
    oscillator.start(now)
    oscillator.stop(now + duration)
  }
}
