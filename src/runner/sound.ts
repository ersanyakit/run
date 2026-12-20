import { pickupStrike } from './gamelan';
import musicURL from './audio/gamelan-loop.mp3';

type Sound = 'start' | 'step' | 'jump' | 'land' | 'pepper' | 'pickup' | 'finish';
const musicVolume = .39;
let context: AudioContext | undefined;
let master: GainNode | undefined;
let enabled = true;
let noise: AudioBuffer | undefined;
let music: AudioBuffer | undefined;
let musicLoad: Promise<void> | undefined;
let musicWanted = false;
let musicOffset = 0;
let playing: { source: AudioBufferSourceNode; gain: GainNode; startedAt: number } | undefined;

async function decode(ctx: AudioContext, url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Run audio unavailable');
  return ctx.decodeAudioData(await response.arrayBuffer());
}

function prepareRunAudio() {
  const ctx = context;
  if (!ctx || !enabled) return;
  musicLoad ??= decode(ctx, musicURL).then(buffer => {
    if (ctx !== context) return;
    music = buffer;
    syncMusic();
  }).catch(() => { if (ctx === context) musicLoad = undefined; });
}

function syncMusic() {
  const ctx = context;
  if (!musicWanted || !enabled || document.hidden || ctx?.state !== 'running') {
    if (ctx && playing && music) {
      musicOffset = (musicOffset + ctx.currentTime - playing.startedAt) % music.duration;
      playing.gain.gain.cancelScheduledValues(ctx.currentTime);
      playing.gain.gain.setTargetAtTime(0, ctx.currentTime, .035);
      playing.source.stop(ctx.currentTime + .16);
      playing = undefined;
    }
    if (!musicWanted) musicOffset = 0;
    return;
  }
  if (playing || !music || !master) return;
  const source = ctx.createBufferSource(), gain = ctx.createGain();
  source.buffer = music;
  source.loop = true;
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.setTargetAtTime(musicVolume, ctx.currentTime, .13);
  source.connect(gain).connect(master);
  source.start(ctx.currentTime, musicOffset);
  playing = { source, gain, startedAt: ctx.currentTime };
}

export function setRunMusic(active: boolean) {
  musicWanted = active;
  if (active) prepareRunAudio();
  syncMusic();
}

export function setRunSound(value: boolean) {
  enabled = value;
  if (context && master) master.gain.setTargetAtTime(value ? .8 : 0, context.currentTime, .015);
  syncMusic();
}

// Call synchronously from touch, click or key events so iOS can grant audio playback.
export function unlockRunSound(preload = false): Promise<void> {
  syncMusic();
  if (preload || musicWanted) prepareRunAudio();
  if (!enabled || document.hidden || context?.state === 'running') return Promise.resolve();
  try {
    const BrowserAudio = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!BrowserAudio) return Promise.resolve();
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) {
      try { session.type = 'playback'; } catch { /* Optional in WebViews. */ }
    }
    if (!context || context.state === 'closed') {
      context = new BrowserAudio();
      master = context.createGain();
      master.gain.value = .8;
      master.connect(context.destination);
      noise = undefined;
      music = undefined;
      musicLoad = undefined;
      playing = undefined;
      const created = context;
      created.addEventListener('statechange', () => { if (context === created) syncMusic(); });
    }
    const primer = context.createBufferSource();
    primer.buffer = context.createBuffer(1, 1, context.sampleRate);
    primer.connect(master!);
    primer.start();
    const resume = context.resume();
    if (preload || musicWanted) prepareRunAudio();
    return resume.then(syncMusic, () => {});
  } catch { return Promise.resolve(); }
}

export function playRunSound(sound: Sound) {
  if (context?.state === 'running') {
    runSound(sound);
    return;
  }
  const started = performance.now();
  void unlockRunSound().then(() => {
    if (performance.now() - started < 500) runSound(sound);
  });
}

export function runSound(sound: Sound) {
  const ctx = context;
  if (!enabled || !ctx || !master || ctx.state !== 'running' || document.hidden) return;
  const now = ctx.currentTime;
  if (sound === 'pickup') {
    const accent = playing && music
      ? pickupStrike(musicOffset + now - playing.startedAt, music.duration)
      : { delay: .045, hz: 588 };
    // A short rising pop followed by a bright, beat-aligned pair of chimes.
    const root = accent.hz || 588;
    const pop = ctx.createOscillator(), gain = ctx.createGain();
    pop.frequency.setValueAtTime(290, now);
    pop.frequency.exponentialRampToValueAtTime(830, now + .065);
    gain.gain.setValueAtTime(.001, now);
    gain.gain.exponentialRampToValueAtTime(.17, now + .008);
    gain.gain.exponentialRampToValueAtTime(.001, now + .085);
    pop.connect(gain).connect(master);
    pop.start(now);
    pop.stop(now + .09);
    strike(ctx, master, now + accent.delay, root, .15, .18);
    strike(ctx, master, now + accent.delay + .068, root * 1.5, .12, .28);
    return;
  }
  if (sound === 'step' || sound === 'land') {
    const source = ctx.createBufferSource(), envelope = ctx.createGain(), low = ctx.createBiquadFilter();
    const landing = sound === 'land';
    source.buffer = footstepNoise(ctx);
    low.type = 'lowpass';
    low.frequency.value = landing ? 640 : 480 + Math.random() * 180;
    envelope.gain.setValueAtTime(landing ? .42 : .23, now);
    envelope.gain.exponentialRampToValueAtTime(.001, now + (landing ? .11 : .07));
    source.connect(low).connect(envelope).connect(master);
    source.start(now);
    return;
  }
  const notes = {
    pepper: [588, 788, 974], start: [294, 440, 588], finish: [389, 440, 588, 788], jump: [389, 440],
  }[sound];
  const interval = sound === 'pepper' ? .052 : sound === 'jump' ? .034 : .075;
  for (const [i, hz] of notes.entries()) {
    strike(ctx, master, now + i * interval, hz, sound === 'jump' ? .10 : .16, sound === 'jump' ? .11 : .22);
  }
}

function strike(ctx: AudioContext, output: GainNode, at: number, hz: number, volume: number, length: number) {
  const modes = [[1, .82, 1], [2.71, .24, .46], [4.54, .11, .24]];
  for (const [ratio, strength, sustain] of modes) {
    const tone = ctx.createOscillator(), envelope = ctx.createGain();
    const end = at + length * sustain;
    tone.frequency.value = hz * ratio;
    envelope.gain.setValueAtTime(.001, at);
    envelope.gain.exponentialRampToValueAtTime(volume * strength, at + .004);
    envelope.gain.exponentialRampToValueAtTime(.001, end);
    tone.connect(envelope).connect(output);
    tone.start(at);
    tone.stop(end + .005);
  }
}

function footstepNoise(ctx: AudioContext) {
  if (!noise) {
    noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .12), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  }
  return noise;
}

export function runHaptic(event: 'start' | 'pepper' | 'finish' | 'lane' | 'jump') {
  if (document.hidden) return;
  const app = window.Telegram?.WebApp;
  try {
    const api = app?.HapticFeedback;
    if (api && app.isVersionAtLeast?.('6.1') !== false) {
      if (event === 'finish' && api.notificationOccurred) api.notificationOccurred('success');
      else if (event === 'lane' && api.selectionChanged) api.selectionChanged();
      else api.impactOccurred(event === 'pepper' ? 'heavy' : 'light');
      return;
    }
  } catch { /* Some WebViews expose the Telegram bridge but reject vibration requests. */ }
  try {
    const patterns = { pepper: [42, 32, 25], finish: [17, 35, 24], start: 18, jump: 16, lane: 10 };
    navigator.vibrate?.(patterns[event]);
  } catch { /* Haptics depend on device settings. */ }
}
