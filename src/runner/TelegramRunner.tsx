import { names } from './characters';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Swords, ExternalLink, Footprints, Gift, Play, Send, Square, Trophy, Volume2, VolumeX, Smartphone } from 'lucide-react';
import valley from '../assets/images/landing/pepper-valley.avif';
import { getFruitBadge } from '../game/cropArt';
import { PepperVariety, PEPPERS } from '../game/peppers';
import { featureFlags } from '../featureFlags';
import { CharacterPicker } from './CharacterPicker';
import { PepperCollection } from './PepperCollection';
import { DuelHUD, DuelLobby, DuelResult } from './Duel';
import { IncomingChallenge } from './DuelChallenge';
import { bridgeCourse, type Room } from './bridges';
import { call, type Character, type RunState, savedToken, saveToken, telegramApp, type Drop, type Player, type Profile } from './api';
import { defaultCourse, locateNeighborhood, neighborhoodCourse, type Course } from './course';
import { formatDistance, hudCount, hudDistance, totalDistance } from './distance';
import { Avatar, OnlinePlayers } from './OnlinePlayers';
import { ShareScore } from './ShareScore';
import { telegramShareURL } from './shareMentions';
import { RunFeedback } from './RunFeedback';
import { RunnerBadge } from './RunnerBadge';
import { RunTrack } from './RunTrack';
import { newSceneCycle } from './scenes';
import { RunJoystick } from './RunJoystick';
import { RunSteering } from './runnerPath';
import { bindRunAudio, playRunSound, runHaptic, setRunMusic, setRunSound, unlockRunSound } from './sound';
import { useRunner } from './useRunner';
import './runner.css';
import './hud.css';

type Screen = 'duel' | 'result' | 'home' | 'run' | 'peppers' | 'rank' | 'invite' | 'credits';
const pepperKinds = Object.values(PepperVariety);
const orientationSensor = () => window.DeviceOrientationEvent as
  (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined;

function fullscreen() {
  const app = window.Telegram?.WebApp;
  if (!app?.initData || app.isFullscreen || !app.isVersionAtLeast?.('8.0')) return;
  try { app.requestFullscreen?.(); } catch { app.expand(); }
}

function PepperStories({ peppers, selected, onSelect }: {
  peppers: Profile['peppers']; selected?: PepperVariety; onSelect: (kind: PepperVariety) => void;
}) {
  return <ul className="telegram-pepper-stories" aria-label="Choose a pepper to send">
    {pepperKinds.map(kind => {
      const pepper = PEPPERS[kind];
      const quantity = peppers[kind] ?? 0;
      const content = <>
        <span className="telegram-story-ring">
          <span className="telegram-story-disc"><img src={getFruitBadge(kind)} alt="" /></span>
          <strong className="telegram-story-count" data-large={quantity >= 100} data-long={quantity >= 10000}>{quantity}</strong>
        </span>
        <span className="telegram-story-name">{pepper.name}</span>
      </>;
      return <li key={kind} style={{ '--pepper-ink': pepper.fruit, '--pepper-glow': pepper.highlight } as React.CSSProperties}>
        <button className="telegram-story-action" type="button" onClick={() => onSelect(kind)}
          disabled={!quantity} aria-pressed={selected === kind} aria-label={pepper.name + ', ' + quantity + ' available'}>
          {content}
        </button>
      </li>;
    })}
  </ul>;
}

export default function TelegramRunner() {
  const [token, setToken] = useState('');
  const [profile, setProfile] = useState<Profile>();
  const [status, setStatus] = useState('Signing in to Telegram…');
  const [notice, setNotice] = useState('');
  const [screen, setScreen] = useState<Screen>('home');
  const previousScreen = useRef<Screen>('home');
  const [character, setCharacter] = useState<Character>('sumo');
  const [invite, setInvite] = useState('');
  const [room, setRoom] = useState<Room>();
  const [result, setResult] = useState<RunState>();
  const remember = (code: string) => {
    setInvite(code);
    try { localStorage.setItem('duel-' + profile?.player.id, code); } catch { /* Optional storage */ }
  };
  const chooseRunner = (value: Character) => {
    setCharacter(value);
    void call('character', token, { character: value }).catch(() => setNotice('Runner saved on this device only. Choose again to sync.'));
    try { localStorage.setItem('runner-' + profile?.player.id, value); } catch { /* Optional storage */ }
  };
  const [course, setCourse] = useState<Course>();
  const [cycle,setCycle] = useState<ReturnType<typeof newSceneCycle>>();
  const [trackReady, setTrackReady] = useState(false);
  const [courseNote, setCourseNote] = useState('');
  const startEpoch = useRef(0);
  const pickupOrigin = useRef<((drop: Drop) => { x: number; y: number } | undefined) | undefined>(undefined);
  const bag = useRef<HTMLDivElement>(null);
  const effects = useRef<HTMLDivElement>(null);
  const [byScore, setByScore] = useState(false);
  const [board, setBoard] = useState<Player[]>([]);
  const [boardStatus, setBoardStatus] = useState('');
  const rankByScore = (next: boolean) => {
    if (next === byScore) return;
    setBoard([]);
    setByScore(next);
  };
  const [reward, setReward] = useState<Drop>();
  const [variety, setVariety] = useState<PepperVariety>();
  const [packetLink, setPacketLink] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [muted, setMuted] = useState(false);
  const tiltRequest = useRef(0);
  const [tiltControls, setTiltControls] = useState(false);
  const [controlsNote, setControlsNote] = useState('');
  const soundedRun = useRef<string | undefined>(undefined);
  const [steering] = useState(() => new RunSteering());

  const signIn = useCallback(async () => {
    setStatus('Signing in to Telegram…');
    const telegram = await telegramApp();
    telegram?.ready();
    telegram?.expand();
    fullscreen();
    if (!telegram?.initData) {
      setStatus('Open the game in Telegram to start running.');
      return;
    }
    const previous = savedToken();
    try {
      let data: Profile;
      try {
        data = await call<Profile>('telegram/login', previous, { initData: telegram.initData, invite: new URLSearchParams(location.search).get("invite") ?? "" });
      } catch (err) {
        if (!previous) throw err;
        data = await call<Profile>('me', previous);
      }
      const current = data.token ?? previous;
      saveToken(current);
      setToken(current);
      setProfile(data);
      const start = new URLSearchParams(telegram.initData).get('start_param') || new URLSearchParams(location.search).get('invite') || '';
      let code = /^d_[A-Za-z0-9_-]{16}$/.test(start) ? start.slice(2) : '';
      if (data.character) setCharacter(data.character);
      try {
        const chosen = data.character || localStorage.getItem('runner-' + data.player.id);
        if (chosen && Object.hasOwn(names, chosen)) setCharacter(chosen as Character);
        if (!start) code = localStorage.getItem('duel-' + data.player.id) || '';
      } catch { /* Optional storage */ }
      if (code) { setInvite(code); setScreen('duel'); }
      setNotice(data.notice || '');
      setStatus('');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Unable to sign in with Telegram.');
    }
  }, []);
  useEffect(() => {
    const splash = document.getElementById('chili-splash');
    let active = true;
    let timer: number | undefined;
    void signIn().finally(() => {
      if (!active || !splash) return;
      timer = window.setTimeout(() => {
        splash.dataset.ready = 'true';
        timer = window.setTimeout(() => splash.remove(), 240);
      }, Math.max(0, 1150 - performance.now()));
    });
    return () => { active = false; window.clearTimeout(timer); };
  }, [signIn]);

  const reloadProfile = useCallback(() => {
    if (!token) return;
    void call<Profile>('me', token).then(setProfile).catch(() => {
      setNotice('Unable to refresh your profile. Try again.');
    });
  }, [token]);

  const runner = useRunner(token, screen === 'run' && trackReady && token ? course : undefined, character, drop => {
    setReward(drop);
    runHaptic('pepper');
    playRunSound('pickup');
    const target = bag.current?.querySelector('.run-medal');
    const layer = effects.current;
    if (!target || !layer) return;
    const source = pickupOrigin.current?.(drop);
    const announce = () => {
      const count = document.createElement('span');
      count.className = 'telegram-claim-count';
      count.textContent = '+' + (drop.points ?? 1);
      const origin = source;
      if (origin) {
        count.style.left = Math.max(32, Math.min(innerWidth-32, origin.x + (origin.x < innerWidth/2 ? 70 : -70)))+'px';
        count.style.top = (origin.y - 40)+'px';
      }
      count.addEventListener('animationend', () => count.remove(), { once: true });
      layer.append(count);
    };
    announce();
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) return;
    const rect = target.getBoundingClientRect();
    const x = Math.max(22, Math.min(innerWidth - 22, source?.x ?? innerWidth * .5));
    const y = Math.max(100, Math.min(innerHeight - 105, source?.y ?? innerHeight * .60));
    const endX = rect.left + rect.width * .5 - x;
    const endY = rect.top + rect.height * .5 - y;
    const burst = document.createElement('span');
    burst.className = 'telegram-claim-ripple';
    burst.style.left = x + 'px';
    burst.style.top = y + 'px';
    burst.style.color = PEPPERS[drop.variety].highlight;
    for (let i = 0; i < 6; i++) {
      const spark = document.createElement('i');
      spark.style.setProperty('--spark-angle', `${i * 60 + 15}deg`);
      burst.append(spark);
    }
    const fruit = document.createElement('span');
    fruit.className = 'telegram-claim-flight';
    fruit.style.setProperty('--pepper-glow', PEPPERS[drop.variety].highlight);
    fruit.style.left = x + 'px';
    fruit.style.top = y + 'px';
    const image = document.createElement('img');
    image.src = getFruitBadge(drop.variety) ?? '';
    image.alt = '';
    fruit.append(image);
    layer.append(burst, fruit);
    const fly = fruit.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: `translate(-50%,-50%) translate(${endX * .24 + (x < innerWidth/2 ? -50 : 50)}px,${endY * .28 - 24}px) rotate(20deg) scale(1.07)`, opacity: .9, offset: .31 },
      { transform: `translate(-50%,-50%) translate(${endX}px,${endY}px) rotate(-14deg) scale(.38)`, opacity: .2 },
    ], { duration: 375, easing: 'cubic-bezier(.15,.5,.4,1)', fill: 'both' });
    void fly.finished.then(() => {
      fruit.remove();
      burst.remove();
      target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: .42 }, { transform: 'scale(1)' }], 260);
    }, () => { fruit.remove(); burst.remove(); });
  }, final => {
    const epoch = startEpoch.current;
    const flights = Array.from(effects.current?.querySelectorAll('.telegram-claim-flight') ?? [])
      .flatMap(fruit => fruit.getAnimations().map(animation => animation.finished));
    void Promise.allSettled(flights).then(() => {
      if (epoch !== startEpoch.current) return;
      tiltRequest.current++;
      runHaptic('finish');
      playRunSound('finish');
      setStopping(false);
      setTiltControls(false);
      setCourse(undefined);
      if (final.duel) {
        remember('');
        setResult(final);
        setScreen('result');
      } else setScreen('home');
      reloadProfile();
    });
  }, cycle?.opening);
  useEffect(() => token ? bindRunAudio() : undefined, [token]);
  const runID = runner.state?.id;
  const racing = !runner.state?.duel || runner.state.duel.phase === 'racing';
  const playMusic = racing && screen === 'run' && !!runID && !stopping && !runner.ended;
  useEffect(() => {
    setRunMusic(playMusic);
    return () => setRunMusic(false);
  }, [playMusic]);
  useEffect(() => {
    if (!racing || screen !== 'run' || !runID || soundedRun.current === runID) return;
    soundedRun.current = runID;
    playRunSound('start');
    runHaptic('start');
  }, [runID, screen, racing]);
  const { turn, steer, jump, slide, turnBack } = runner;
  useEffect(() => {
    if (screen !== 'run') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      const key = event.key.toLowerCase();
      if (!['arrowleft','arrowright','arrowup','arrowdown','a','d','w','s','u',' '].includes(key)) return;
      const target = event.target;
      if (target instanceof HTMLElement &&
          (target.closest('dialog,input,textarea,select,[contenteditable=true]') || (key === ' ' && target.closest('button')))) return;
      event.preventDefault();
      if (event.repeat) return;
      if (['a', 'arrowleft', 'd', 'arrowright'].includes(key)) {
        const side = key === 'a' || key === 'arrowleft' ? -1 : 1;
        steering.request(side);
        turn(side);
      }
      else if (key === 's' || key === 'arrowdown') slide();
      else if (key === 'u') turnBack();
      else jump();
    };
    const telegram = window.Telegram?.WebApp;
    telegram?.disableVerticalSwipes?.();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      telegram?.enableVerticalSwipes?.();
    };
  }, [screen, turn, jump, slide, turnBack, steering]);

  const enableTilt = async (automatic=false) => {
    const request = ++tiltRequest.current;
    if (tiltControls && !automatic) { setTiltControls(false); setControlsNote(''); return; }
    const sensor = orientationSensor();
    const telegram = window.Telegram?.WebApp;
    const native = telegram?.isVersionAtLeast?.('8.0') && telegram.DeviceOrientation && telegram.onEvent && telegram.offEvent;
    if (automatic && !native && !navigator.maxTouchPoints && !matchMedia('(pointer: coarse)').matches && !sensor?.requestPermission) return;
    try {
      const allowed = native || (sensor && (!sensor.requestPermission || await sensor.requestPermission() === 'granted'));
      if (request !== tiltRequest.current) return;
      if (!allowed) {
        setTiltControls(false);
        setControlsNote('Tilt is unavailable. Swipe or use A / D.');
        return;
      }
      setTiltControls(true);
      setControlsNote('Hold your phone level to calibrate tilt.');
    } catch {
      if (request !== tiltRequest.current) return;
      setTiltControls(false);
      setControlsNote('Tap the phone button to allow tilt, or swipe.');
    }
  };
  useEffect(() => {
    if (!controlsNote) return;
    const hide=window.setTimeout(()=>setControlsNote(''),3200);
    return ()=>window.clearTimeout(hide);
  },[controlsNote]);
  useEffect(() => {
    if (screen !== 'run' || !course || !tiltControls) return;
    let neutral: number | undefined;
    let lastAngle: number | undefined;
    let zone = 0;
    let source: 'browser' | 'telegram' | undefined;
    let active = true;
    const acceptOrientation = (from: 'browser' | 'telegram', beta: number | null, gamma: number | null) => {
      if (!active || document.hidden || beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;
      // The browser and Telegram can both publish the same motion. Take the
      // first valid stream until the app returns to the foreground.
      if (source && from!==source) return;
      source=from;
      const angle = ((window.screen.orientation?.angle ?? window.orientation ?? 0) + 360) % 360;
      const roll = angle === 90 ? beta : angle === 270 ? -beta : angle === 180 ? -gamma : gamma;
      if (angle !== lastAngle) {
        if (zone) steer(1);
        lastAngle = angle;
        neutral = undefined;
        zone = 0;
      }
      if (neutral === undefined) {
        neutral = roll;
        setControlsNote('Tilt left or right · Level to center');
        return;
      }
      const delta = roll - neutral;
      // Separate thresholds prevent small hand movements from toggling lanes.
      const next = Math.abs(delta) >= 8 ? Math.sign(delta) : Math.abs(delta) <= 4 ? 0 : zone;
      if (steering.active) {
        zone = next;
      } else if (next !== zone && steer(1 + next)) {
        if (next) steering.request(next);
        zone = next;
      }
    };
    const orientation = (event: DeviceOrientationEvent) => acceptOrientation('browser',event.beta, event.gamma);
    const telegram = window.Telegram?.WebApp;
    const native = telegram?.isVersionAtLeast?.('8.0') ? telegram.DeviceOrientation : undefined;
    const orientationChanged = () => {
      if (native?.isStarted && Number.isFinite(native.beta) && Number.isFinite(native.gamma)) {
        acceptOrientation('telegram',native.beta * 180 / Math.PI, native.gamma * 180 / Math.PI);
      }
    };
    // On iOS a WebView fallback may need a fresh gesture if Telegram
    // advertised the sensor but never supplied a reading.
    let asked = false;
    const requestFallback = async (event: PointerEvent) => {
      const sensor = orientationSensor();
      if (source || asked || !sensor?.requestPermission || !(event.target instanceof Element) ||
          !event.target.closest('.telegram-track')) return;
      asked = true;
      const granted = await sensor.requestPermission().catch(() => 'denied');
      if (active && !source && granted!=='granted') setControlsNote('Motion access unavailable. Swipe to steer.');
    };
    const useBrowser = () => {
      if (!active || source) return;
      window.addEventListener('deviceorientation', orientation);
      if (native && orientationSensor()?.requestPermission && !asked) {
        window.addEventListener('pointerup',requestFallback);
      }
    };
    const startNative = () => {
      if (!native || !active || !telegram?.onEvent || !telegram.offEvent || native.isStarted) return;
      try {
        native.start({ refresh_rate: 50, need_absolute: false }, started => {
          if (!active) { if (started) native.stop(); return; }
          if (!started) useBrowser();
        });
      } catch { useBrowser(); }
    };
    if (native) telegram?.onEvent?.('deviceOrientationChanged', orientationChanged);
    let retry: number | undefined;
    const recalibrate = () => {
      if (document.hidden) return;
      neutral=undefined;
      lastAngle=undefined;
      source=undefined;
      window.clearTimeout(retry);
      if (native && telegram?.onEvent && telegram.offEvent) {
        startNative();
        retry=window.setTimeout(useBrowser,1800);
      } else useBrowser();
    };
    document.addEventListener('visibilitychange',recalibrate);
    window.addEventListener('pageshow',recalibrate);
    telegram?.onEvent?.('activated',recalibrate);
    recalibrate();
    return () => {
      active = false;
      window.clearTimeout(retry);
      document.removeEventListener('visibilitychange',recalibrate);
      window.removeEventListener('pageshow',recalibrate);
      window.removeEventListener('pointerup',requestFallback);
      telegram?.offEvent?.('activated',recalibrate);
      telegram?.offEvent?.('deviceOrientationChanged', orientationChanged);
      if (native?.isStarted) native.stop();
      window.removeEventListener('deviceorientation',orientation);
    };
  }, [screen, course, tiltControls, steer, steering]);
  useEffect(() => {
    if (screen !== 'rank' || !token) return;
    let current = true;
    setBoard([]);
    setBoardStatus('Loading the leaderboard…');
    void call<{ players: Player[] }>(byScore ? 'leaderboard?by=score' : 'leaderboard', token).then(result => {
      if (!current) return;
      setBoard(result.players);
      setBoardStatus(result.players.length ? '' : 'No runners on the leaderboard yet.');
    }).catch(() => { if (current) setBoardStatus('Unable to load the leaderboard.'); });
    return () => { current = false; };
  }, [screen, token, byScore]);

  const share = async (link: string, text: string) => {
    const url = telegramShareURL(link,text);
    const telegram = await telegramApp();
    if (telegram?.openTelegramLink) telegram.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  };
  const buildPacket = async () => {
    if (!profile || !variety || sending || !profile.peppers[variety]) return;
    setSending(true);
    setNotice('');
    try {
      const result = await call<{ link: string }>('pepper-invites', token, { variety });
      setPacketLink(result.link);
      runHaptic('pepper');
      reloadProfile();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Unable to create a Pepper Invite.'); }
    finally { setSending(false); }
  };
  const open = (next: Screen) => {
    setNotice('');
    setScreen(next);
    if (next === 'invite') reloadProfile();
  };
  const moreReferrals = async () => {
    if (!profile) return;
    try {
      const next = await call<{ players: Player[] }>('referrals?offset=' + profile.referredPlayers.length, token);
      setProfile(current => {
        if (!current) return current;
        const known = new Set(current.referredPlayers.map(person => person.id));
        return { ...current, referredPlayers: [...current.referredPlayers, ...next.players.filter(person => !known.has(person.id))] };
      });
    } catch { setNotice('Unable to load more referrals.'); }
  };
  const leaveRun = () => {
    tiltRequest.current++;
    setTiltControls(false);
    if (!runner.state || runner.ended) {
      if (course?.room) {
        void call('duels/' + course.room + '/leave', token, {}).catch(() => {});
        remember('');
        setRoom(undefined);
      }
      startEpoch.current++;
      setStopping(false);
      setCourse(undefined);
      open('home');
      reloadProfile();
      return;
    }
    if (stopping) return;
    setStopping(true);
    runner.stop();
  };
  const startSolo = (route: Course) => {
    setCycle(newSceneCycle(profile!.player.id));
    setCourse(route);
  };
  const useDefaultCourse = () => {
    startEpoch.current++;
    setCourseNote('Running in Kadıköy. Allow location access to run near you next time.');
    startSolo(defaultCourse);
  };
  const startRun = async (duel?: Room) => {
    setRoom(duel);
    setResult(undefined);
    void unlockRunSound(true);
    setControlsNote('');
    // iOS needs the original tap, before fullscreen or any geolocation await.
    void enableTilt(true);
    fullscreen();
    const epoch = ++startEpoch.current;
    setTrackReady(false);
    setReward(undefined);
    setStopping(false);
    setCourse(undefined);
    setCourseNote('Finding streets near you…');
    open('run');
    if (duel) {
      remember(duel.code);
      setCourse(bridgeCourse(duel));
      setCourseNote('');
      return;
    }
    const saved = profile?.checkpoint;
    if (saved) setCourseNote('Restoring your last position…');
    const position = saved ?? await locateNeighborhood();
    if (startEpoch.current !== epoch) return;
    if (!position) { useDefaultCourse(); return; }
    let wait: number | undefined;
    const nearby = await Promise.race([
      neighborhoodCourse(position, saved).catch(() => undefined),
      new Promise<undefined>(resolve => { wait = window.setTimeout(() => resolve(undefined), 4700); }),
    ]);
    if (wait !== undefined) window.clearTimeout(wait);
    if (startEpoch.current !== epoch) return;
    if (nearby) {
      startSolo(nearby);
      setCourseNote('');
    } else if (saved) {
      setCourseNote('Could not load your saved street. Try again or choose Kadıköy.');
    } else useDefaultCourse();
  };
  const total = Object.values(profile?.peppers ?? {}).reduce((sum, amount) => sum + (amount ?? 0), 0);
  const canControl = racing && trackReady && !!runner.state && !runner.issue && !stopping;

  const audioButton = <button className="telegram-audio" type="button" onClick={() => {
    const next = !muted;
    setMuted(next);
    setRunSound(!next);
    if (!next) playRunSound('start');
  }} aria-label={muted ? 'Enable sound' : 'Mute sound'}>{muted ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>;

  return <main className="telegram-shell" data-screen={screen} style={{ '--runner-backdrop': `url("${valley}")` } as React.CSSProperties}>
    <div className="telegram-content">
      {runner.online && <OnlinePlayers token={token} online={runner.online} running={screen === 'run'} />}
      <header className="telegram-header">
        <div className="telegram-brand"><Footprints size={19} /> <span>Chili<em>Run</em></span></div>
        {screen !== 'duel' && screen !== 'result' && <button type="button" className="telegram-credits-toggle" onClick={() => {
          if (screen === 'credits') open(previousScreen.current);
          else {
            previousScreen.current = screen;
            open('credits');
          }
          window.scrollTo(0, 0);
        }}>
          {screen === 'credits' ? <><ArrowLeft size={15} /> Back</> : 'Credits'}
        </button>}
        {audioButton}
        {profile && <div className="telegram-identity"><Avatar player={profile.player} /><span>{profile.player.name}</span></div>}
      </header>

      {screen === 'credits' && <section className="telegram-card telegram-credits">
        <p className="telegram-kicker">ChiliRun</p>
        <h1>Credits</h1>
        <h2>Maps &amp; streets</h2>
        {[
          ['© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright'],
          ['© OpenMapTiles', 'https://openmaptiles.org/'],
          ['OpenFreeMap', 'https://openfreemap.org/'],
          ['MapLibre GL JS', 'https://maplibre.org/maplibre-gl-js/'],
        ].map(([label, url]) => (
          <a key={url} href={url} target="_blank" rel="noreferrer">
            {label}<ExternalLink size={16} aria-hidden="true" />
          </a>
        ))}
      </section>}

      {!profile && screen !== 'credits' && <section className="telegram-card telegram-entry">
        <p className="telegram-kicker">ChiliRun</p>
        <h1>Ready to run?</h1>
        <p role="status">{status}</p>
        <a className="telegram-primary" href="https://t.me/chilirun_bot?startapp=run"><Send size={17} /> Open in Telegram</a>
        <button className="telegram-plain" onClick={() => void signIn()}>Try again</button>
      </section>}

      {profile && notice && <p className="telegram-notice" role="status">{notice}</p>}

      {profile && screen === 'home' && <>
        <section className="telegram-home game-lobby" aria-label="ChiliRun lobby">
          <div className="lobby-stats" aria-label="Runner stats">
            <div className="run-counter"><RunnerBadge kind="distance" /><span>Best run<strong title={formatDistance(profile.player.bestMM)}>{hudDistance(profile.player.bestMM)}</strong></span></div>
            <div className="run-counter"><RunnerBadge kind="peppers" /><span>Peppers<strong title={total.toLocaleString('en')}>{hudCount(total)}</strong></span></div>
            <div className="run-counter"><RunnerBadge kind="score" /><span>XP<strong title={(profile.stats?.xp ?? 0).toLocaleString('en')}>{hudCount(profile.stats?.xp ?? 0)}</strong></span></div>
          </div>
          <CharacterPicker value={character} choose={chooseRunner} home />
          <div className="lobby-actions">
            <button className="telegram-secondary lobby-duel" onClick={() => { void unlockRunSound(true); open('duel'); }}><Swords size={22} /> Duel</button>
            <button className="telegram-primary lobby-play" onTouchEnd={() => { void unlockRunSound(true); }} onClick={() => void startRun()}>
              <Play size={25} fill="currentColor" /> {profile.checkpoint ? 'Continue run' : 'Start run'}
            </button>
          </div>
        </section>
      </>}

      {profile && screen === 'peppers' && <PepperCollection peppers={profile.peppers} daily={profile.daily} />}

      {profile && runner.challenge && invite !== runner.challenge.code && <IncomingChallenge challenge={runner.challenge}
        canOpen={screen !== 'run' && screen !== 'duel'} dismiss={runner.dismissChallenge} open={() => {
          if (!runner.challenge || screen === 'run' || screen === 'duel') return;
          remember(runner.challenge.code);
          runner.dismissChallenge();
          open('duel');
        }} />}

      {profile && screen === 'duel' && <DuelLobby token={token} invite={invite} share={share} remember={remember} picker={<CharacterPicker value={character} choose={chooseRunner} />}
        close={() => open('home')} start={next => void startRun(next)} />}
      {screen === 'result' && room && result && <DuelResult token={token} room={room} state={result} close={() => { setRoom(undefined); open('home'); }} />}

      {profile && screen === 'run' && <section className="telegram-game">
        {course && <RunTrack cycle={course.room ? undefined : cycle} character={character} checkpoint={runner.checkpoint} course={course} onReady={setTrackReady} latest={runner.latest} pose={runner.pose} steering={steering} jumpAt={runner.jumpAt}
          slideAt={runner.slideAt} desiredLane={runner.desiredLane} pickupOrigin={pickupOrigin} turn={turn} jump={jump} slide={slide} />}
        {racing && runner.state && !stopping && <ShareScore key={runner.state.id} token={token} mode="run" run={runner.state} />}
        {runner.state && <RunFeedback state={runner.state} />}
        {room && <DuelHUD state={runner.state} room={room} />}
        <div className="telegram-claim-layer" ref={effects} aria-hidden="true" />
        <div className="telegram-run-hud">
          <div className="run-counter" aria-label="Distance">
            <RunnerBadge kind="distance" /><strong title={formatDistance(runner.state?.mm ?? 0)}>{hudDistance(runner.state?.mm ?? 0)}</strong>
          </div>
          <div className="run-counter" ref={bag} aria-label="Peppers collected">
            <RunnerBadge kind="peppers" pepper={reward?.variety} />
            <strong title={String(runner.state?.collected ?? 0)}>{hudCount(runner.state?.collected ?? 0)}</strong>
          </div>
          <button className="telegram-tilt" type="button" aria-label="Tilt controls" aria-pressed={tiltControls} onClick={() => void enableTilt()}><Smartphone size={17} /></button>
          {audioButton}
          <button className="telegram-stop" onClick={leaveRun} disabled={stopping && !runner.ended} aria-label="Finish run"><Square size={17} fill="currentColor" /></button>
        </div>
        {(!course || runner.issue) && <div className="telegram-run-setup">
          <strong>{course ? runner.issue : courseNote}</strong>
          <div>{course ? runner.ended
            ? <button type="button" onClick={leaveRun}>Back to home</button>
            : <button type="button" onClick={runner.reconnect}>Reconnect</button>
            : <>{profile.checkpoint && <button onClick={() => void startRun()}>Retry</button>}
              <button type="button" onClick={useDefaultCourse}>Run in Kadıköy now</button></>}</div>
        </div>}
        <div className="telegram-run-note" role="status" data-tutorial={canControl && !stopping && !runner.syncing}>
          {stopping ? 'Saving your run…' : runner.issue || (runner.syncing ? 'Syncing your run…' : controlsNote) || (canControl ? 'Swipe ↑ jump · ↓ slide · ← → steer' : course ? 'Preparing streets…' : courseNote)}
        </div>
        <RunJoystick disabled={!canControl} steering={steering} steer={steer} jump={jump} turnBack={room ? slide : turnBack} duel={!!room} />
      </section>}

      {profile && screen === 'rank' && <section className="leaderboard" aria-labelledby="leaderboard-title">
        <header className="rank-banner">
          <Trophy className="rank-banner-trophy" size={52} aria-hidden="true" />
          <h1 id="leaderboard-title">Leaderboard</h1>
          <div className="rank-personal">
            <span>{byScore ? 'Your best score' : 'Your total distance'}</span>
            <strong>{byScore ? profile.player.bestScore.toLocaleString('en') + ' pts' : totalDistance(profile.player.totalMM)}</strong>
          </div>
        </header>
        {profile.player.totalMM > 0 && <ShareScore token={token} mode={byScore ? 'score' : 'total'} />}
        <div className="runner-ranks" aria-label="Rank by">
          <button aria-pressed={!byScore} onClick={() => rankByScore(false)}><Footprints size={16} /> Total distance</button>
          <button aria-pressed={byScore} onClick={() => rankByScore(true)}><Trophy size={16} /> Score</button>
        </div>
        {boardStatus && <p className="rank-status" role="status">{boardStatus}</p>}
        <ol className="rank-standings" data-podium={board.length >= 3}>{board.map((player, index) => <li key={player.id}
          data-place={index + 1} data-self={player.id === profile.player.id}>
          <span className="rank-place" aria-label={`Rank ${index + 1}`}>{index + 1}</span>
          <Avatar player={player} />
          <strong className="rank-player-name" title={player.name}>{player.name}</strong>
          <span className="runner-rank-value">
            {byScore ? <><b>{player.bestScore.toLocaleString('en')} pts</b><small>{totalDistance(player.totalMM)}</small></> : <b>{totalDistance(player.totalMM)}</b>}
          </span>
        </li>)}</ol>
      </section>}

      {profile && screen === 'invite' && <section className="telegram-invite invite-page" aria-labelledby="invite-title">
        <header className="invite-hero">
          <div className="invite-reward-art" aria-hidden="true">
            <img src={getFruitBadge(PepperVariety.LongGreen)} alt="" />
            <img src={getFruitBadge(PepperVariety.Habanero)} alt="" />
            <img src={getFruitBadge(PepperVariety.Chili)} alt="" />
          </div>
          <h1 id="invite-title">Invite friends</h1>
          <p className="invite-reward"><strong>+100</strong> peppers for each friend who joins</p>
          <button className="telegram-primary invite-share" type="button"
            onClick={() => void share(profile.referralLink, 'Join me in ChiliRun!')}><Send size={17} /> Share my referral link</button>
        </header>
        <section className="invite-referrals" aria-labelledby="invite-referrals-title">
          <h2 id="invite-referrals-title">My referrals <span>{profile.referrals} joined</span></h2>
          {profile.referredPlayers?.length ? <ul className="telegram-referrals">
            {profile.referredPlayers.map(person => <li key={person.id}><Avatar player={person} /><strong>{person.name}</strong><span>+100 peppers</span></li>)}
          </ul> : <p className="invite-empty">No referrals yet.</p>}
          {profile.referredPlayers?.length < profile.referrals && <button className="telegram-secondary" onClick={() => void moreReferrals()}>Show more referrals</button>}
        </section>
        {featureFlags.pepperInvites && profile.flags.pepperPackets && <section className="invite-referrals">
          <h2>Send a pepper packet</h2>
          <p>Tap a pepper from your bag to send it to a friend.</p>
          <PepperStories peppers={profile.peppers} selected={variety} onSelect={kind => {
            setVariety(kind);
            setPacketLink('');
            setNotice('');
            runHaptic('start');
            playRunSound('pepper');
          }} />
          <button className="telegram-primary telegram-packet-action" type="button" onClick={() => void buildPacket()}
            disabled={sending || !variety || !profile.peppers[variety]}>
            <Gift size={18} /> {sending ? 'Creating invite…' : variety ? 'Send ' + PEPPERS[variety].name : 'Choose a pepper'}
          </button>
          {packetLink && <button className="telegram-secondary" onClick={() => void share(packetLink, 'I sent you a pepper in ChiliRun 🌶️')}><Send size={17} /> Share Pepper Invite</button>}
        </section>}
      </section>}

      {profile && screen !== 'run' && screen !== 'duel' && screen !== 'result' && <nav className="telegram-nav" aria-label="Main menu">
        <button aria-current={screen === 'home' ? 'page' : undefined} onClick={() => open('home')}><Footprints /> Run</button>
        <button aria-current={screen === 'peppers' ? 'page' : undefined} onClick={() => { open('peppers'); reloadProfile(); }}><Gift /> Peppers</button>
        <button aria-current={screen === 'rank' ? 'page' : undefined} onClick={() => open('rank')}><Trophy /> Rankings</button>
        <button aria-current={screen === 'invite' ? 'page' : undefined} onClick={() => open('invite')}><Gift /> Invite</button>
      </nav>}
    </div>
  </main>;
}
