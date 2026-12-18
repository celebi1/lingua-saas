/**
 * Procedural Web Audio API sound effects (zero external audio files).
 * Lazily unlocks AudioContext on first user gesture; includes mute toggle persisted in localStorage.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = (() => {
    try {
      return localStorage.getItem('lingua_sfx_muted') === '1';
    } catch {
      return false;
    }
  })();

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(value: boolean): void {
    this.muted = value;
    try {
      localStorage.setItem('lingua_sfx_muted', value ? '1' : '0');
    } catch {
      // ignore storage errors in restricted WebViews
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private getCtx(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private tone(freq: number, endFreq: number, duration: number, type: OscillatorType, gainPeak = 0.16, delay = 0) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  correct() {
    this.tone(523.25, 659.25, 0.12, 'triangle', 0.18, 0);
    this.tone(659.25, 783.99, 0.16, 'triangle', 0.18, 0.08);
  }

  wrong() {
    this.tone(220, 130, 0.22, 'sawtooth', 0.14, 0);
    this.tone(160, 100, 0.24, 'square', 0.09, 0.07);
  }

  combo(level = 2) {
    const base = Math.min(880, 440 + level * 70);
    this.tone(base, base * 1.25, 0.09, 'sine', 0.16, 0);
    this.tone(base * 1.25, base * 1.5, 0.11, 'sine', 0.18, 0.06);
    this.tone(base * 1.5, base * 2, 0.15, 'triangle', 0.16, 0.12);
  }

  laser() {
    this.tone(1200, 220, 0.16, 'sawtooth', 0.12, 0);
    this.tone(900, 180, 0.12, 'sine', 0.1, 0.02);
  }

  explosion() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bufferSize = Math.floor(ctx.sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(90, now + 0.26);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    this.tone(120, 38, 0.22, 'sine', 0.2, 0);
  }

  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => this.tone(n, n, 0.18, 'triangle', 0.18, i * 0.1));
  }

  pop() {
    this.tone(380, 760, 0.09, 'sine', 0.18, 0);
  }

  hit() {
    this.tone(180, 65, 0.18, 'sawtooth', 0.18, 0);
  }
}

export const soundEngine = new SoundEngine();
