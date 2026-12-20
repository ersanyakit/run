import type { Hunter } from './api';
import huntersURL from './audio/hunters.mp3';
import { pickupStrike } from './gamelan';
import musicURL from './audio/gamelan-loop.mp3';

type Sound = 'pursuit' | 'start' | 'step' | 'jump' | 'land' | 'pepper' | 'pickup' | 'hit' | 'slide' | 'fire' | 'catch' | 'finish';
const musicVolume = .39;
let context: AudioContext | undefined;
let master: GainNode | undefined;
let enabled = true;
let noise: AudioBuffer | undefined;
let music: AudioBuffer | undefined;
let voices: AudioBuffer | undefined;
let loadingVoices = false;
let voiceRetry: number | undefined;
let voiceDelay = 500;
let currentVoice: AudioBufferSourceNode | undefined;
let bed: GainNode | undefined;
type Pursuer = Hunter | 'hydra';
const voiceIndex: Record<Pursuer, number> = { wolf:0, bear:1, lion:2, dinosaur:3, reaper:4, dragon:3, snake:2, hydra:3 };
let musicLoad: Promise<void> | undefined;
let musicWanted = false;
let inactive = false;
let retryTimer: number | undefined;
let retryDelay = 500;
let resuming: Promise<void> | undefined;
let resumeAt = -Infinity;
const audible = () => enabled && !document.hidden && !inactive;
let musicOffset = 0;
let playing: { source: AudioBufferSourceNode; gain: GainNode; startedAt: number } | undefined;

function clearRetry() {
  window.clearTimeout(retryTimer);
  retryTimer = undefined;
}

async function decode(ctx: AudioContext, url: string) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error('Run audio unavailable');
    return await ctx.decodeAudioData(await response.arrayBuffer());
  } finally {
    window.clearTimeout(timer);
  }
}

function prepareRunAudio() {
  const ctx = context;
  if (ctx && audible() && !voices && !loadingVoices && voiceRetry===undefined) {
    loadingVoices = true;
    void decode(ctx,huntersURL).then(buffer=>{
      if (buffer.duration<11.7) throw new Error('Incomplete chase audio');
      voices=buffer;
      voiceDelay=500;
    }).catch(()=>{
      if (!musicWanted || !audible()) return;
      voiceRetry=window.setTimeout(()=>{
        voiceRetry=undefined;
        if (musicWanted) prepareRunAudio();
      },voiceDelay);
      voiceDelay=Math.min(8000,voiceDelay*2);
    }).finally(()=>{loadingVoices=false;});
  }
  if (!ctx || ctx.state === 'closed' || !audible() || music || musicLoad || retryTimer !== undefined) return;
  musicLoad = decode(ctx, musicURL).then(buffer => {
    if (ctx !== context) return;
    music = buffer;
    retryDelay = 500;
    syncMusic();
  }).catch(() => {
    if (ctx !== context || !musicWanted || !audible()) return;
    retryTimer = window.setTimeout(() => {
      retryTimer = undefined;
      if (musicWanted) prepareRunAudio();
    }, retryDelay);
    retryDelay = Math.min(15000, retryDelay * 2);
  }).finally(() => { if (ctx === context) musicLoad = undefined; });
}

const attackLayers = new Set<AudioScheduledSourceNode>();
function stopLayers() {
  for(const layer of attackLayers) layer.stop();
  attackLayers.clear();
}

function stopVoice() {
  stopLayers();
  window.clearTimeout(voiceRetry);
  voiceRetry=undefined;
  if (currentVoice) {
    currentVoice.stop();
    currentVoice=undefined;
  }
  if (context && bed && context.state!=='closed') {
    bed.gain.cancelScheduledValues(context.currentTime);
    bed.gain.setTargetAtTime(1,context.currentTime,.025);
  }
}

function syncMusic() {
  const ctx = context;
  if (!musicWanted || !audible() || ctx?.state !== 'running') {
    stopVoice();
    if (ctx && playing && music) {
      musicOffset = (musicOffset + ctx.currentTime - playing.startedAt) % music.duration;
      const old = playing;
      playing = undefined;
      if (ctx.state === 'running') {
        old.gain.gain.cancelScheduledValues(ctx.currentTime);
        old.gain.gain.setTargetAtTime(0, ctx.currentTime, .035);
        old.source.stop(ctx.currentTime + .16);
      } else {
        old.gain.disconnect();
        if (ctx.state !== 'closed') old.source.stop();
      }
    }
    if (!musicWanted) musicOffset = 0;
    return;
  }
  if (playing || !music || !bed) return;
  const source = ctx.createBufferSource(), gain = ctx.createGain();
  source.buffer = music;
  source.loop = true;
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.setTargetAtTime(musicVolume, ctx.currentTime, .13);
  source.connect(gain).connect(bed);
  source.start(ctx.currentTime, musicOffset);
  playing = { source, gain, startedAt: ctx.currentTime };
  source.onended = () => {
    if (playing?.source !== source) return;
    playing = undefined;
    syncMusic();
  };
}

export function setRunMusic(active: boolean) {
  musicWanted = active;
  if (active) void unlockRunSound();
  else {
    clearRetry();
    retryDelay = 500;
    syncMusic();
  }
}

function updateOutput() {
  if (context && context.state !== 'closed' && master) {
    master.gain.cancelScheduledValues(context.currentTime);
    master.gain.setTargetAtTime(audible() ? .8 : 0, context.currentTime, .015);
  }
  if (audible() && musicWanted) void unlockRunSound();
  else {
    clearRetry();
    syncMusic();
  }
}

export function setRunSound(value: boolean) {
  enabled = value;
  updateOutput();
}

// A WebView can leave resume() pending until a trusted gesture. A later tap
// must still call resume synchronously, without accumulating queued footsteps.
export function unlockRunSound(preload = false, gesture = false): Promise<void> {
  if (!audible()) return Promise.resolve();
  try {
    if (!context || context.state === 'closed') {
      const BrowserAudio = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!BrowserAudio) return Promise.resolve();
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      if (session) {
        try { session.type = 'playback'; } catch { /* Optional in WebViews. */ }
      }
      const created = new BrowserAudio();
      context = created;
      master = created.createGain();
      master.gain.value = .8;
      master.connect(created.destination);
      bed=created.createGain();
      bed.connect(master);
      noise = undefined;
      musicLoad = undefined;
      playing = undefined;
      resuming = undefined;
      clearRetry();
      // An already decoded AudioBuffer can be reused by the new context.
      created.addEventListener('statechange', () => {
        if (context !== created) return;
        syncMusic();
        if (created.state !== 'running' && musicWanted && audible()) void unlockRunSound();
      });
    }
    if (preload || musicWanted) prepareRunAudio();
    const ctx = context;
    if (ctx.state === 'running') {
      syncMusic();
      return Promise.resolve();
    }
    const now = performance.now();
    if (!gesture && resuming && now - resumeAt < 1000) return resuming;
    resumeAt = now;
    const primer = ctx.createBufferSource();
    primer.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    primer.connect(master!);
    primer.start();
    const pending = ctx.resume().then(() => {
      if (ctx === context) syncMusic();
    }, () => {}).finally(() => { if (resuming === pending) resuming = undefined; });
    resuming = pending;
    return pending;
  } catch { return Promise.resolve(); }
}

// Attach before a duel invitation can start a run asynchronously.
export function bindRunAudio() {
  const app = window.Telegram?.WebApp;
  let check: number | undefined;
  // Native openLink can return via focus, visibilitychange or activated in
  // any order. isActive is occasionally still stale inside those callbacks.
  const wake = () => {
    if (document.hidden) return;
    inactive = false;
    updateOutput();
    window.clearTimeout(check);
    const ctx = context, clock = ctx?.currentTime;
    if (!ctx || !musicWanted || !enabled) return;
    check = window.setTimeout(() => {
      if (!audible() || !musicWanted || ctx !== context) return;
      // iOS can report running after a handoff with a stalled audio clock.
      if (ctx.state === 'running' && ctx.currentTime === clock) {
        context = undefined;
        master = undefined;
        playing = undefined;
        void ctx.close().catch(() => {});
      }
      void unlockRunSound();
    }, 450);
  };
  const down = () => {
    if (document.hidden) return;
    if (inactive) wake();
    if (context?.state !== 'running') void unlockRunSound(false, true);
  };
  const hide = () => {
    window.clearTimeout(check);
    inactive = true;
    updateOutput();
  };
  const visibility = () => document.hidden ? hide() : wake();
  const online = () => { clearRetry(); retryDelay = 500; updateOutput(); };
  const gestures = ['pointerdown', 'pointerup', 'touchend', 'keydown'] as const;
  for (const name of gestures) window.addEventListener(name, down, { capture: true, passive: true });
  window.addEventListener('focus', wake);
  window.addEventListener('pageshow', wake);
  window.addEventListener('pagehide', hide);
  window.addEventListener('online', online);
  document.addEventListener('visibilitychange', visibility);
  app?.onEvent?.('activated', wake);
  app?.onEvent?.('deactivated', hide);
  if (app?.isActive === false || document.hidden) hide();
  else wake();
  return () => {
    window.clearTimeout(check);
    for (const name of gestures) window.removeEventListener(name, down, true);
    window.removeEventListener('focus', wake);
    window.removeEventListener('pageshow', wake);
    window.removeEventListener('pagehide', hide);
    window.removeEventListener('online', online);
    document.removeEventListener('visibilitychange', visibility);
    app?.offEvent?.('activated', wake);
    app?.offEvent?.('deactivated', hide);
    clearRetry();
  };
}

export function playRunSound(sound: Sound, hunter?: Pursuer) {
  if (!audible()) return;
  if (context?.state === 'running') {
    runSound(sound,hunter);
    return;
  }
  const started = performance.now();
  void unlockRunSound().then(() => {
    if (performance.now() - started < 500) runSound(sound,hunter);
  });
}

// Shape a breath from turbulent air and a pulsing throat. Sibilants sit
// above the music on phone speakers, the second Hydra voice enters late.
function monsterBreath(ctx:AudioContext, bus:GainNode, hunter:Pursuer, jet:boolean) {
  const snake=hunter==='snake', hydra=hunter==='hydra';
  const now=ctx.currentTime;
  const duration=jet ? .94 : 1.42;
  const layer=(source:AudioScheduledSourceNode, channel:AudioNode, delay:number, level:number) => {
    const start=now+delay;
    const envelope=ctx.createGain();
    envelope.gain.setValueAtTime(0,start);
    envelope.gain.linearRampToValueAtTime(level,start+(jet ? .065 : .19));
    envelope.gain.linearRampToValueAtTime(level*.62,start+duration*.57);
    envelope.gain.exponentialRampToValueAtTime(.001,start+duration);
    channel.connect(envelope).connect(bus);
    attackLayers.add(source);
    source.onended=()=>attackLayers.delete(source);
    source.start(start);
    source.stop(start+duration);
  };
  const wind=ctx.createBufferSource();
  wind.buffer=footstepNoise(ctx);
  wind.loop=true;
  wind.playbackRate.value=.84+Math.random()*.28;
  const filter=ctx.createBiquadFilter();
  filter.type='bandpass';
  filter.Q.value=snake ? 1.5 : .72;
  filter.frequency.setValueAtTime(snake ? 2100 : 330,now);
  filter.frequency.exponentialRampToValueAtTime(snake ? 5400 : jet ? 1760 : 790,now+.18);
  filter.frequency.exponentialRampToValueAtTime(snake ? 1350 : 180,now+duration);
  wind.connect(filter);
  layer(wind,filter,0,jet ? .5 : snake ? .37 : .21);
  for(let i=0;i<(hydra ? 3 : 1);i++) {
    const delay=i*.114,start=now+delay;
    const throat=ctx.createOscillator(), resonance=ctx.createBiquadFilter();
    throat.type='sawtooth';
    const pitch=(snake ? 104 : hydra ? [61,81,48][i] : 52)*(1+Math.random()*.09);
    throat.frequency.setValueAtTime(pitch,start);
    throat.frequency.exponentialRampToValueAtTime(pitch*1.66,start+.13);
    throat.frequency.exponentialRampToValueAtTime(pitch*.65,start+duration);
    const flutter=ctx.createOscillator(), depth=ctx.createGain();
    flutter.frequency.value=snake ? 43 : 19+i*6;
    depth.gain.value=pitch*.32;
    flutter.connect(depth).connect(throat.frequency);
    flutter.start(start);
    flutter.stop(start+duration);
    resonance.type='lowpass';
    resonance.Q.value=6;
    resonance.frequency.setValueAtTime(snake ? 1150 : 480+i*110,start);
    resonance.frequency.exponentialRampToValueAtTime(145,start+duration);
    throat.connect(resonance);
    layer(throat,resonance,delay,snake ? .072 : hydra ? .087 : .17);
  }
}

export function runSound(sound: Sound, hunter?: Pursuer) {
  const ctx = context;
  const output=bed;
  if (!audible() || !ctx || !master || !output || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (sound === 'fire') {
    if (hunter) monsterBreath(ctx,master,hunter,true);
    return;
  }
  if (hunter && (sound==='pursuit' || sound==='hit' || sound==='catch')) {
    const distant=sound==='pursuit', caught=sound==='catch';
    const start=now+.015;
    const duration=caught ? 2.18 : distant ? 1.68 : 1.47;
    // Keep one call per pack. Duck footsteps, pickup notes and music together.
    currentVoice?.stop();
    const source=ctx.createBufferSource(), envelope=ctx.createGain();
    currentVoice=source;
    source.onended=()=>{if (currentVoice===source) currentVoice=undefined;};
    output.gain.cancelScheduledValues(now);
    output.gain.setTargetAtTime(distant ? .55 : .28,now,.018);
    output.gain.setTargetAtTime(1,start+duration-.22,.135);
    envelope.gain.setValueAtTime(0,start);
    envelope.gain.linearRampToValueAtTime(caught ? .86 : distant ? .54 : .74,start+.035);
    envelope.gain.setTargetAtTime(0,start+duration-.32,.077);
    envelope.connect(master);
    if(hunter==='snake' || hunter==='dragon' || hunter==='hydra') {
      monsterBreath(ctx,envelope,hunter,false);
    }
    if (voices && hunter!=='snake') {
      source.buffer=voices;
      source.playbackRate.value=(hunter==='hydra' ? .72 : hunter==='dragon' ? .81 : caught ? .91 : distant ? 1.03 : .98)+Math.random()*.045;
      if (hunter==='hydra') source.playbackRate.linearRampToValueAtTime(.94,start+.74);
      if (hunter==='dragon') source.playbackRate.exponentialRampToValueAtTime(.57,start+1.2);
      source.connect(envelope);
      source.start(start,voiceIndex[hunter]*2.4);
    } else {
      // A short filtered growl still plays on the first hit on slow networks.
      prepareRunAudio();
      const filter=ctx.createBiquadFilter();
      filter.type='bandpass';
      filter.frequency.setValueAtTime(hunter==='snake' ? 4100 : [720,285,430,360,960][voiceIndex[hunter]],start);
      filter.frequency.exponentialRampToValueAtTime(154,start+duration);
      source.loop=true;
      source.buffer=footstepNoise(ctx);
      source.connect(filter).connect(envelope);
      source.start(start);
    }
    source.stop(start+duration);
    if (caught && hunter !== 'hydra' && hunter !== 'dragon' && hunter !== 'snake') {
      const cut = hunter==='reaper';
      const attack=ctx.createBufferSource(), sweep=ctx.createBiquadFilter(), gain=ctx.createGain();
      attack.buffer=footstepNoise(ctx);
      attack.loop=true;
      sweep.type='bandpass';
      sweep.frequency.setValueAtTime(cut ? 470 : 2300,now+.17);
      sweep.frequency.exponentialRampToValueAtTime(cut ? 4900 : 180,now+.36);
      gain.gain.setValueAtTime(.001,now+.17);
      gain.gain.linearRampToValueAtTime(.42,now+.29);
      gain.gain.exponentialRampToValueAtTime(.001,now+.45);
      attack.connect(sweep).connect(gain).connect(master);
      attack.start(now+.17);
      attack.stop(now+.45);
      strike(ctx,master,now+.31,cut ? 1260 : 97,.15,cut ? .4 : .19);
      if (!cut) strike(ctx,master,now+.49,72,.13,.16);
    }
    if (!distant) sound='hit';
  }
  if (sound==='pursuit') return;
  if (sound === 'catch') {
    const snap = ctx.createOscillator(), gain = ctx.createGain();
    snap.type = 'triangle';
    snap.frequency.setValueAtTime(95, now);
    snap.frequency.exponentialRampToValueAtTime(485, now + .16);
    snap.frequency.exponentialRampToValueAtTime(65, now + .37);
    gain.gain.setValueAtTime(.001, now);
    gain.gain.linearRampToValueAtTime(.2, now + .09);
    gain.gain.exponentialRampToValueAtTime(.001, now + .39);
    snap.connect(gain).connect(output);
    snap.start(now);
    snap.stop(now + .4);
    strike(ctx, output, now + .29, 154, .18, .14);
    return;
  }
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
    pop.connect(gain).connect(output);
    pop.start(now);
    pop.stop(now + .09);
    strike(ctx, output, now + accent.delay, root, .15, .18);
    strike(ctx, output, now + accent.delay + .068, root * 1.5, .12, .28);
    return;
  }
  if (sound === 'slide' || sound === 'hit') {
    const hit = sound === 'hit';
    const source = ctx.createBufferSource(), envelope = ctx.createGain(), filter = ctx.createBiquadFilter();
    source.buffer = footstepNoise(ctx);
    source.loop = true;
    const end = now + (hit ? .22 : .4);
    filter.type = hit ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(hit ? 720 : 1800, now);
    filter.frequency.exponentialRampToValueAtTime(hit ? 95 : 320, end);
    envelope.gain.setValueAtTime(.001, now);
    envelope.gain.linearRampToValueAtTime(hit ? .52 : .13, now+.012);
    envelope.gain.exponentialRampToValueAtTime(.001,end);
    source.connect(filter).connect(envelope).connect(output);
    source.start(now);
    source.stop(end);
    if (hit) strike(ctx,output,now,103,.22,.18);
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
    source.connect(low).connect(envelope).connect(output);
    source.start(now);
    return;
  }
  const notes = {
    pepper: [588, 788, 974], start: [294, 440, 588], finish: [389, 440, 588, 788], jump: [389, 440],
  }[sound];
  const interval = sound === 'pepper' ? .052 : sound === 'jump' ? .034 : .075;
  for (const [i, hz] of notes.entries()) {
    strike(ctx, output, now + i * interval, hz, sound === 'jump' ? .10 : .16, sound === 'jump' ? .11 : .22);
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

let impactUntil = 0;
export function runHaptic(event: 'start' | 'pepper' | 'finish' | 'lane' | 'jump' | 'land' | 'hit' | 'catch') {
  if (document.hidden || inactive) return;
  const impact = event==='hit' || event==='catch';
  const now = performance.now();
  // A collect or a lane change must not interrupt a strong vibration pattern.
  if (!impact && now<impactUntil && event!=='finish') return;
  if (event==='finish') impactUntil=0;
  if (impact) impactUntil=now+(event==='catch' ? 460 : 260);
  const app = window.Telegram?.WebApp;
  try {
    const api = app?.HapticFeedback;
    if (api && app.isVersionAtLeast?.('6.1') !== false) {
      if (impact) {
        const until = impactUntil;
        api.impactOccurred('heavy');
        for (const delay of event==='catch' ? [140,310] : [130]) {
          window.setTimeout(() => {
            if (document.hidden || inactive || until!==impactUntil || performance.now()>=until) return;
            try { api.impactOccurred('heavy'); } catch { /* Bridge disconnected */ }
          },delay);
        }
      }
      else if (event === 'finish' && api.notificationOccurred) api.notificationOccurred('success');
      else if (event === 'lane' && api.selectionChanged) api.selectionChanged();
      else api.impactOccurred(event === 'land' ? 'medium' : 'light');
      return;
    }
  } catch { /* Some WebViews expose the Telegram bridge but reject vibration requests. */ }
  try {
    const patterns = { hit: [95,35,105], catch:[100,40,105,65,135], land:35, pepper:12, finish:[17,35,24], start:18, jump:16, lane:10 };
    navigator.vibrate?.(patterns[event]);
  } catch { /* Haptics depend on device settings. */ }
}
