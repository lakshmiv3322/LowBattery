type SoundName = 'tap' | 'connect' | 'hurt' | 'end' | 'boundary'

export class AudioSystem {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private humGain: GainNode | null = null
  private humTone: OscillatorNode | null = null
  private humOvertone: OscillatorNode | null = null
  private anxiousGain: GainNode | null = null
  private muted = false

  start() {
    if (!this.context) {
      this.context = new AudioContext()
      this.master = this.context.createGain()
      this.master.gain.value = this.muted ? 0 : 0.65
      this.master.connect(this.context.destination)

      this.humGain = this.context.createGain()
      this.humGain.gain.value = 0.0001
      this.humTone = this.context.createOscillator()
      this.humTone.type = 'sine'
      this.humTone.frequency.value = 58
      this.humOvertone = this.context.createOscillator()
      this.humOvertone.type = 'triangle'
      this.humOvertone.frequency.value = 87
      const overtoneGain = this.context.createGain()
      overtoneGain.gain.value = 0.28
      this.humTone.connect(this.humGain)
      this.humOvertone.connect(overtoneGain).connect(this.humGain)
      this.humGain.connect(this.master)
      this.humTone.start()
      this.humOvertone.start()

      this.anxiousGain = this.context.createGain()
      this.anxiousGain.gain.value = 0.0001
      const anxious = this.context.createOscillator()
      anxious.type = 'sawtooth'
      anxious.frequency.value = 72
      const filter = this.context.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 180
      anxious.connect(filter).connect(this.anxiousGain).connect(this.master)
      anxious.start()
    }
    if (this.context.state === 'suspended') void this.context.resume()
  }

  updateMood(roomEnergy: number, anxious: boolean, quiet: boolean) {
    if (!this.context || !this.humGain || !this.humTone || !this.humOvertone || !this.anxiousGain) return
    const now = this.context.currentTime
    const energy = Math.max(0, Math.min(3, roomEnergy))
    this.humGain.gain.setTargetAtTime(quiet ? 0.012 : 0.018 + energy * 0.007, now, 0.18)
    this.humTone.frequency.setTargetAtTime(58 + energy * 7, now, 0.2)
    this.humOvertone.frequency.setTargetAtTime(87 + energy * 11, now, 0.2)
    this.anxiousGain.gain.setTargetAtTime(anxious ? 0.018 : 0.0001, now, anxious ? 0.07 : 0.18)
  }

  playIntroChord() {
    this.start()
    if (this.muted || !this.context || !this.master) return
    const now = this.context.currentTime
    const chordGain = this.context.createGain()
    chordGain.gain.setValueAtTime(0.0001, now)
    chordGain.gain.linearRampToValueAtTime(0.12, now + 0.18)
    chordGain.gain.setTargetAtTime(0.0001, now + 2.4, 0.65)
    chordGain.connect(this.master)
    for (const [index, frequency] of [392, 494, 587, 784].entries()) {
      const tone = this.context.createOscillator()
      tone.type = index === 3 ? 'sine' : 'triangle'
      tone.frequency.value = frequency
      const voiceGain = this.context.createGain()
      voiceGain.gain.value = index === 3 ? 0.24 : 0.17
      tone.connect(voiceGain).connect(chordGain)
      tone.start(now + index * 0.035)
      tone.stop(now + 4)
    }
  }

  toggle() {
    this.muted = !this.muted
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.65, this.context.currentTime, 0.025)
    }
    return this.muted
  }

  play(name: SoundName) {
    if (this.muted) return
    this.start()
    if (!this.context || !this.master) return
    const ctx = this.context
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    const now = ctx.currentTime
    const notes: Record<SoundName, readonly [number, number, number, OscillatorType, number]> = {
      tap: [260, 180, 0.05, 'triangle', 0.045],
      connect: [523, 784, 0.28, 'sine', 0.07],
      hurt: [130, 58, 0.32, 'triangle', 0.08],
      end: [392, 196, 0.42, 'sine', 0.06],
      boundary: [740, 1040, 0.42, 'sine', 0.045],
    }
    const [from, to, duration, type, volume] = notes[name]
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, now)
    oscillator.frequency.exponentialRampToValueAtTime(to, now + duration)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    oscillator.connect(gain).connect(this.master)
    oscillator.start(now)
    oscillator.stop(now + duration)
  }
}
