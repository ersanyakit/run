import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Swords, ExternalLink, CircleUserRound, Footprints, Gift, Play, Send, Square, Trophy, Volume2, VolumeX, Smartphone } from 'lucide-react';
import valley from '../assets/images/landing/pepper-valley.avif';
import { getFruitBadge } from '../game/cropArt';
import { PepperVariety, PEPPERS } from '../game/peppers';
import { featureFlags } from '../featureFlags';
import { CharacterPicker } from './CharacterPicker';
import { DuelHUD, DuelLobby, DuelResult, Stats } from './Duel';
import { bridgeCourse, type Room } from './bridges';
import { call, type Character, type RunState, savedToken, saveToken, telegramApp, type Drop, type Player, type Profile } from './api';
import { defaultCourse, locateNeighborhood, neighborhoodCourse, type Course } from './course';
import { RunTrack } from './RunTrack';
import { RunJoystick } from './RunJoystick';
import { RunSteering } from './runnerPath';
import { playRunSound, runHaptic, runSound, setRunMusic, setRunSound, unlockRunSound } from './sound';
import { useRunner } from './useRunner';
import './runner.css';

type Screen = 'duel' | 'result' | 'home' | 'run' | 'peppers' | 'rank' | 'invite' | 'credits';
const formatDistance = (mm: number) => new Intl.NumberFormat('en', {maximumFractionDigits:0}).format(mm / 1000) + ' m';
const pepperKinds = Object.values(PepperVariety);

function fullscreen() {
  const app = window.Telegram?.WebApp;
  if (!app?.initData || app.isFullscreen || !app.isVersionAtLeast?.('8.0')) return;
  try { app.requestFullscreen?.(); } catch { app.expand(); }
}

function PepperStories({ peppers, selected, onSelect }: {
  peppers: Profile['peppers']; selected?: PepperVariety; onSelect?: (kind: PepperVariety) => void;
}) {
  return <ul className="telegram-pepper-stories" aria-label={onSelect ? 'Choose a pepper to send' : 'Pepper collection'}>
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
        {onSelect
          ? <button className="telegram-story-action" type="button" onClick={() => onSelect(kind)}
              disabled={!quantity} aria-pressed={selected === kind} aria-label={pepper.name + ', ' + quantity + ' available'}>
              {content}
            </button>
          : <button className="telegram-story-action" type="button" aria-label={pepper.name + ', ' + quantity + ' in your bag'}
              onClick={() => { playRunSound('pepper'); runHaptic('start'); }}>{content}</button>}
      </li>;
    })}
  </ul>;
}

function Avatar({ player }: { player: Player }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [player.photo]);
  return <span className="telegram-profile-photo">
    {player.photo && !failed
      ? <img src={player.photo} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <CircleUserRound aria-hidden="true" />}
  </span>;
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
  const picker = <CharacterPicker value={character} choose={value => {
    setCharacter(value);
    void call('character', token, { character: value }).catch(() => setNotice('Runner saved on this device only. Choose again to sync.'));
    try { localStorage.setItem('runner-' + profile?.player.id, value); } catch { /* Optional storage */ }
  }} />;
  const [course, setCourse] = useState<Course>();
  const [trackReady, setTrackReady] = useState(false);
  const [courseNote, setCourseNote] = useState('');
  const startEpoch = useRef(0);
  const pickupOrigin = useRef<((drop: Drop) => { x: number; y: number } | undefined) | undefined>(undefined);
  const bag = useRef<HTMLDivElement>(null);
  const effects = useRef<HTMLDivElement>(null);
  const [board, setBoard] = useState<Player[]>([]);
  const [boardStatus, setBoardStatus] = useState('');
  const [reward, setReward] = useState<Drop>();
  const [variety, setVariety] = useState<PepperVariety>();
  const [packetLink, setPacketLink] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [muted, setMuted] = useState(false);
  const browserTilt = useRef(false);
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
        if (chosen === 'sheikh' || chosen === 'athlete') setCharacter(chosen);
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
    const target = bag.current;
    const layer = effects.current;
    if (!target || !layer) return;
    const announce = () => {
      const count = document.createElement('span');
      count.className = 'telegram-claim-count';
      count.textContent = '+1';
      count.addEventListener('animationend', () => count.remove(), { once: true });
      target.append(count);
    };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !Element.prototype.animate) { announce(); return; }
    const rect = target.getBoundingClientRect();
    const source = pickupOrigin.current?.(drop);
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
    fruit.className = 'telegram-claim-flight telegram-pepper-bubble';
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
      { transform: `translate(-50%,-50%) translate(${endX * .16 + 24}px,${endY * .22 - 38}px) rotate(20deg) scale(1.32)`, opacity: 1, offset: .36 },
      { transform: `translate(-50%,-50%) translate(${endX}px,${endY}px) rotate(-14deg) scale(.38)`, opacity: .2 },
    ], { duration: 500, easing: 'cubic-bezier(.3,.55,.3,1)', fill: 'both' });
    void fly.finished.then(() => {
      fruit.remove();
      burst.remove();
      target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.18)', offset: .42 }, { transform: 'scale(1)' }], 260);
      announce();
    }, () => { fruit.remove(); burst.remove(); });
  }, final => {
    const epoch = startEpoch.current;
    const flights = Array.from(effects.current?.querySelectorAll('.telegram-claim-flight') ?? [])
      .flatMap(fruit => fruit.getAnimations().map(animation => animation.finished));
    void Promise.allSettled(flights).then(() => {
      if (epoch !== startEpoch.current) return;
      tiltRequest.current++;
      runHaptic('finish');
      runSound('finish');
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
  });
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
    runSound('start');
    runHaptic('start');
  }, [runID, screen, racing]);
  const { turn, steer, jump, turnBack } = runner;
  useEffect(() => {
    if (screen !== 'run') return;
    const recoverAudio = () => { void unlockRunSound(); };
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
      const key = event.key.toLowerCase();
      if (!['arrowleft','arrowright','arrowup','arrowdown','a','d','w','s',' '].includes(key)) return;
      const target = event.target;
      if (target instanceof HTMLElement &&
          (target.closest('input,textarea,select,[contenteditable=true]') || (key === ' ' && target.closest('button')))) return;
      event.preventDefault();
      if (event.repeat) return;
      recoverAudio();
      if (['a', 'arrowleft', 'd', 'arrowright'].includes(key)) {
        const side = key === 'a' || key === 'arrowleft' ? -1 : 1;
        steering.request(side);
        turn(side);
      }
      else if (key === 's' || key === 'arrowdown') turnBack();
      else jump();
    };
    const telegram = window.Telegram?.WebApp;
    telegram?.disableVerticalSwipes?.();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerup', recoverAudio, true);
    window.addEventListener('touchend', recoverAudio, true);
    window.addEventListener('focus', recoverAudio);
    document.addEventListener('visibilitychange', recoverAudio);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerup', recoverAudio, true);
      window.removeEventListener('touchend', recoverAudio, true);
      window.removeEventListener('focus', recoverAudio);
      document.removeEventListener('visibilitychange', recoverAudio);
      telegram?.enableVerticalSwipes?.();
    };
  }, [screen, turn, jump, turnBack, steering]);

  const enableTilt = async () => {
    const request = ++tiltRequest.current;
    if (tiltControls) { setTiltControls(false); setControlsNote(''); return; }
    const sensor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
    const telegram = window.Telegram?.WebApp;
    const native = !browserTilt.current && telegram?.isVersionAtLeast?.('8.0') && telegram.DeviceOrientation && telegram.onEvent && telegram.offEvent;
    try {
      const allowed = native || (sensor && (!sensor.requestPermission || await sensor.requestPermission() === 'granted'));
      if (request !== tiltRequest.current) return;
      if (!allowed) {
        setControlsNote('Tilt is unavailable. Swipe or use A / D.');
        return;
      }
      setTiltControls(true);
      setControlsNote('Hold your phone level to calibrate tilt.');
    } catch { if (request === tiltRequest.current) setControlsNote('Tilt is unavailable. Swipe or use A / D.'); }
  };
  useEffect(() => {
    if (screen !== 'run' || !course || !tiltControls) return;
    let neutral: number | undefined;
    let lastAngle: number | undefined;
    let zone = 0;
    let seen = false;
    let active = true;
    const acceptOrientation = (beta: number | null, gamma: number | null) => {
      if (!active || document.hidden || beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return;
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
        seen = true;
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
    const orientation = (event: DeviceOrientationEvent) => acceptOrientation(event.beta, event.gamma);
    const telegram = window.Telegram?.WebApp;
    const native = !browserTilt.current && telegram?.isVersionAtLeast?.('8.0') ? telegram.DeviceOrientation : undefined;
    let fallback = false;
    const orientationChanged = () => {
      if (!fallback && native?.isStarted && Number.isFinite(native.beta) && Number.isFinite(native.gamma)) {
        acceptOrientation(native.beta * 180 / Math.PI, native.gamma * 180 / Math.PI);
      }
    };
    const useBrowser = () => {
      if (!active || seen || fallback) return;
      fallback = true;
      browserTilt.current = true;
      window.addEventListener('deviceorientation', orientation);
    };
    if (native && telegram?.onEvent && telegram.offEvent) {
      telegram.onEvent('deviceOrientationChanged', orientationChanged);
      try {
        native.start({ refresh_rate: 50, need_absolute: false }, started => {
          if (!active) { if (started) native.stop(); return; }
          if (!started) useBrowser();
        });
      } catch { useBrowser(); }
    } else useBrowser();
    const retry = window.setTimeout(useBrowser, 1800);
    const timeout = window.setTimeout(() => {
      if (!seen) {
        setTiltControls(false);
        setControlsNote('Tap the phone button to enable tilt, or swipe.');
      }
    }, 4500);
    return () => {
      active = false;
      window.clearTimeout(retry);
      window.clearTimeout(timeout);
      telegram?.offEvent?.('deviceOrientationChanged', orientationChanged);
      if (native?.isStarted) native.stop();
      window.removeEventListener('deviceorientation',orientation);
    };
  }, [screen, course, tiltControls, steer, steering]);
  useEffect(() => {
    if (screen !== 'rank' || !token) return;
    let current = true;
    setBoardStatus('Loading the leaderboard…');
    void call<{ players: Player[] }>('leaderboard', token).then(result => {
      if (!current) return;
      setBoard(result.players);
      setBoardStatus(result.players.length ? '' : 'No runners on the leaderboard yet.');
    }).catch(() => { if (current) setBoardStatus('Unable to load the leaderboard.'); });
    return () => { current = false; };
  }, [screen, token]);

  const share = async (link: string, text: string) => {
    const url = 'https://t.me/share/url?' + new URLSearchParams({ url: link, text }).toString();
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
  const useDefaultCourse = () => {
    startEpoch.current++;
    setCourseNote('Running in Kadıköy. Allow location access to run near you next time.');
    setCourse(defaultCourse);
  };
  const startRun = async (duel?: Room) => {
    setRoom(duel);
    setResult(undefined);
    void unlockRunSound(true);
    browserTilt.current = false;
    fullscreen();
    const epoch = ++startEpoch.current;
    setTrackReady(false);
    setReward(undefined);
    setStopping(false);
    setCourse(undefined);
    setControlsNote('');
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
      setCourse(nearby);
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
      {runner.online !== undefined && <span className="runner-online">{runner.online.toLocaleString('en')} online</span>}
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
        <a className="telegram-primary" href="https://t.me/chilirun_bot?start=run"><Send size={17} /> Open in Telegram</a>
        <button className="telegram-plain" onClick={() => void signIn()}>Try again</button>
      </section>}

      {profile && notice && <p className="telegram-notice" role="status">{notice}</p>}

      {profile && screen === 'home' && <>
        <section className="telegram-card telegram-home">
          <p className="telegram-kicker">ChiliRun</p>
          <h1>Your streets.<br /><em>Your run.</em></h1>
          <p className="telegram-welcome">Run your neighborhood. Collect peppers along the way.</p>
          <div className="runner-profile">{picker}
            {profile.stats && <Stats stats={profile.stats} name="You" />}
          </div>
          <div className="telegram-stats">
            <span>Best distance <strong>{formatDistance(profile.player.bestMM)}</strong></span>
            <span>Peppers in my bag <strong>{total}</strong></span>
          </div>
          <button className="telegram-primary" onTouchEnd={() => { void unlockRunSound(true); }} onClick={() => void startRun()}>
            <Play size={19} fill="currentColor" /> {profile.checkpoint ? 'Continue run' : 'Start run'}
          </button>
          <button className="telegram-secondary" onClick={() => { void unlockRunSound(true); open('duel'); }}><Swords size={19} /> Duel a friend</button>

        </section>
      </>}

      {profile && (screen === 'home' || screen === 'peppers') && (
        <section className="telegram-card telegram-inventory" data-full={screen === 'peppers'}>
          <header className="telegram-inventory-heading">
            <div><h2>My peppers</h2><p>{total} peppers · {pepperKinds.filter(kind => (profile.peppers[kind] ?? 0) > 0).length} of {pepperKinds.length} varieties</p></div>
            {screen === 'home' && <button type="button" onClick={() => { open('peppers'); reloadProfile(); }}>View all <ArrowRight size={15} /></button>}
          </header>
          <PepperStories peppers={profile.peppers} />
        </section>
      )}

      {profile && screen === 'duel' && <DuelLobby token={token} invite={invite} share={share} remember={remember} picker={picker}
        close={() => open('home')} start={next => void startRun(next)} />}
      {screen === 'result' && room && result && <DuelResult room={room} state={result} close={() => { setRoom(undefined); open('home'); }} />}

      {profile && screen === 'run' && <section className="telegram-game">
        {course && <RunTrack character={character} checkpoint={runner.checkpoint} course={course} onReady={setTrackReady} latest={runner.latest} pose={runner.pose} steering={steering} jumpAt={runner.jumpAt}
          pickupOrigin={pickupOrigin} turn={runner.turn} jump={runner.jump} turnBack={runner.turnBack} />}
        {room && <DuelHUD state={runner.state} room={room} />}
        <div className="telegram-claim-layer" ref={effects} aria-hidden="true" />
        <div className="telegram-run-hud">
          <div><Footprints size={18} /> <strong>{formatDistance(runner.state?.mm ?? 0)}</strong></div>
          <div ref={bag} aria-label="Peppers collected">
            {reward ? <img src={getFruitBadge(reward.variety)} alt={PEPPERS[reward.variety].name} /> : <Gift size={18} />}
            <strong>{runner.state?.collected ?? 0}</strong>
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
        <div className="telegram-run-note" role="status">
          {stopping ? 'Saving your run…' : runner.issue || controlsNote || (room ? 'Steer into peppers · Jump for high ones' : canControl ? 'Tap a street or steer · Tap stick to jump' : course ? 'Preparing streets…' : courseNote)}
        </div>
        <RunJoystick disabled={!canControl} steering={steering} steer={steer} jump={jump} turnBack={turnBack} />
      </section>}

      {profile && screen === 'rank' && <section className="telegram-card telegram-table">
        <h1>Leaderboard</h1>
        <p>Ranked by longest run.</p>
        {boardStatus && <p role="status">{boardStatus}</p>}
        <ol>{board.map((player, index) => <li key={player.id} data-self={player.id === profile.player.id}>
          <span>{index + 1}</span><Avatar player={player} /><strong>{player.name}</strong><span>{formatDistance(player.bestMM)}</span>
        </li>)}</ol>
      </section>}

      {profile && screen === 'invite' && <section className="telegram-card telegram-invite">
        <p className="telegram-kicker">Run with friends</p>
        <h1>Pepper Invite</h1>
        <p>{profile.referrals} joined · 100 peppers per referral</p>
        <button className="telegram-secondary" onClick={() => void share(profile.referralLink, 'Join me in ChiliRun!')}><Send size={17} /> Share my referral link</button>
        <h2>My referrals</h2>
        {profile.referredPlayers?.length ? <ul className="telegram-referrals">
          {profile.referredPlayers.map(person => <li key={person.id}><Avatar player={person} /><strong>{person.name}</strong><span>+100 peppers</span></li>)}
        </ul> : <p>No referrals yet.</p>}
        {profile.referredPlayers?.length < profile.referrals && <button className="telegram-secondary" onClick={() => void moreReferrals()}>Show more referrals</button>}
        {featureFlags.pepperInvites && profile.flags.pepperPackets && <>
          <hr />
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
        </>}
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
