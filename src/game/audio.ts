class FarmAudioEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(freq: number, duration: number, type: OscillatorType, gainVal: number, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq * (0.96 + Math.random() * 0.08), now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSelect(): void {
    this.playTone(520, 0.08, 'triangle', 0.06);
  }

  playStake(): void {
    this.playTone(392, 0.11, 'sine', 0.08, 0);
    this.playTone(523.25, 0.14, 'triangle', 0.08, 0.06);
  }

  playMint(): void {
    this.playTone(440, 0.12, 'triangle', 0.09, 0);
    this.playTone(554.37, 0.12, 'triangle', 0.09, 0.07);
    this.playTone(659.25, 0.2, 'sine', 0.1, 0.14);
  }

  playHarvest(): void {
    this.playTone(587.33, 0.1, 'sine', 0.09, 0);
    this.playTone(739.99, 0.12, 'sine', 0.09, 0.06);
    this.playTone(880, 0.24, 'triangle', 0.1, 0.12);
  }

  playError(): void {
    this.playTone(190, 0.14, 'sawtooth', 0.05, 0);
  }
}

export const farmAudio = new FarmAudioEngine();
