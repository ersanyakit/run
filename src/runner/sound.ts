type Sound = 'start' | 'step' | 'pepper' | 'finish';
let context: AudioContext | undefined;
let enabled = true;
let noise: AudioBuffer | undefined;

export function setRunSound(value: boolean) { enabled = value; }
export async function unlockRunSound() {
  try {
    const BrowserAudio = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!BrowserAudio) return;
    context ??= new BrowserAudio();
    if (context.state === 'suspended') await context.resume();
  } catch { /* A WebView can disable audio. */ }
}
export function runSound(sound: Sound) {
  const ctx = context;
  if (!enabled || !ctx || ctx.state !== 'running' || document.hidden) return;
  const now = ctx.currentTime;
  if (sound === 'step') {
    if (!noise) {
      noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .08), ctx.sampleRate);
      const samples = noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource(), envelope = ctx.createGain(), low = ctx.createBiquadFilter();
    source.buffer = noise;
    low.type = 'lowpass';
    low.frequency.value = 380;
    envelope.gain.setValueAtTime(.11, now);
    envelope.gain.exponentialRampToValueAtTime(.001, now + .065);
    source.connect(low).connect(envelope).connect(ctx.destination);
    source.start(now);
    return;
  }
  const notes = sound === 'pepper' ? [660, 880] : sound === 'start' ? [392, 523] : [523, 659, 784];
  for (const [i, hz] of notes.entries()) {
    const at = now + i * .075;
    const tone = ctx.createOscillator(), envelope = ctx.createGain();
    tone.type = 'triangle';
    tone.frequency.value = hz;
    envelope.gain.setValueAtTime(.001, at);
    envelope.gain.exponentialRampToValueAtTime(.11, at + .013);
    envelope.gain.exponentialRampToValueAtTime(.001, at + .115);
    tone.connect(envelope).connect(ctx.destination);
    tone.start(at);
    tone.stop(at + .12);
  }
}

export function runHaptic(event: 'start' | 'pepper' | 'finish') {
  const api = window.Telegram?.WebApp.HapticFeedback;
  try {
    if (event === 'finish' && api?.notificationOccurred) { api.notificationOccurred('success'); return; }
    if (api) { api.impactOccurred(event === 'pepper' ? 'medium' : 'light'); return; }
    navigator.vibrate?.(event === 'finish' ? [17, 35, 24] : 18);
  } catch { /* Haptics depend on device settings. */ }
}
