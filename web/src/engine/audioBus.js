/**
 * iOS Safari Web Audio Bus (ARCHITECTURE.md §8)
 * - Unlocks AudioContext cleanly on the first pointerdown / keydown gesture
 * - Independent music, ambience, and sfx gain buses with mute toggle
 * - Designed for universal .mp3 / .m4a (AAC) assets (never .ogg)
 */
export class AudioBus {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.buses = {};
    this.muted = false;
    this.unlocked = false;
  }

  unlock() {
    if (this.unlocked) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(this.ctx.destination);

      for (const name of ["music", "ambience", "sfx"]) {
        const g = this.ctx.createGain();
        g.gain.value = 1;
        g.connect(this.master);
        this.buses[name] = g;
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    } catch {
      // Non-fatal in headless environments
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  /** Subtle UI/interact blip for tactile feedback before Phase 4 audio files arrive */
  playBlip(freq = 520, duration = 0.05) {
    if (!this.unlocked || this.muted || !this.ctx || !this.buses.sfx) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.06, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(this.buses.sfx);
      osc.start();
      osc.stop(this.ctx.currentTime + duration);
    } catch {}
  }
}
