import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, CircleUserRound, Footprints, Gift, Play, Send, Square, Trophy, Volume2, VolumeX, Smartphone, ArrowUp, RotateCcw } from 'lucide-react';
import valley from '../assets/images/landing/pepper-valley.avif';
import { getFruitBadge } from '../game/cropArt';
import { PepperVariety, PEPPERS } from '../game/peppers';
import { featureFlags } from '../featureFlags';
import { call, savedToken, saveToken, telegramApp, type Drop, type Player, type Profile } from './api';
import { defaultCourse, locateNeighborhood, neighborhoodCourse, type Course } from './course';
import { RunTrack } from './RunTrack';
import { runHaptic, runSound, setRunSound, unlockRunSound } from './sound';
import { useRunner } from './useRunner';
import './runner.css';

type Screen = 'home' | 'run' | 'peppers' | 'rank' | 'invite' | 'credits';
const formatDistance = (mm: number) => new Intl.NumberFormat('en', {maximumFractionDigits:0}).format(mm / 1000) + ' m';
const pepperKinds = Object.values(PepperVariety);

function fullscreen() {
  const app = window.Telegram?.WebApp;
  if (!app?.initData || app.isFullscreen || !app.isVersionAtLeast?.('8.0')) return;
  try { app.requestFullscreen?.(); } catch { app.expand(); }
}

function press(action: () => void) {
  return {
    onPointerDown(event: React.PointerEvent<HTMLButtonElement>) {
      if (event.button === 0) action();
    },
    onClick(event: React.MouseEvent<HTMLButtonElement>) {
      if (event.detail === 0 || !window.PointerEvent) action();
    },
  };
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
              onClick={() => { void unlockRunSound().then(() => runSound('pepper')); runHaptic('start'); }}>{content}</button>}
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
  const [course, setCourse] = useState<Course>();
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
  const [tiltControls, setTiltControls] = useState(false);
  const [pitch, setPitch] = useState(68);
  const [controlsNote, setControlsNote] = useState('');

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

  const runner = useRunner(token, screen === 'run' && token ? course : undefined, drop => {
    setReward(drop);
    runHaptic('pepper');
    runSound('pepper');
    const target = bag.current;
    const layer = effects.current;
    if (!target || !layer) return;
    const bounce = () => target.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.19)', offset: .45 }, { transform: 'scale(1)' }], { duration: 300 });
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { bounce(); return; }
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
    const fruit = document.createElement('span');
    fruit.className = 'telegram-claim-flight telegram-pepper-bubble';
    fruit.style.left = x + 'px';
    fruit.style.top = y + 'px';
    const image = document.createElement('img');
    image.src = getFruitBadge(drop.variety) ?? '';
    image.alt = '';
    fruit.append(image);
    layer.append(burst, fruit);
    const fly = fruit.animate([
      { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
      { transform: `translate(-50%,-50%) translate(${endX * .20 + 16}px,${endY * .27 - 25}px) scale(1.22)`, opacity: 1, offset: .34 },
      { transform: `translate(-50%,-50%) translate(${endX}px,${endY}px) scale(.3)`, opacity: 0 },
    ], { duration: 510, easing: 'cubic-bezier(.2,.68,.38,1)', fill: 'both' });
    fly.finished.then(() => { fruit.remove(); burst.remove(); bounce(); }, () => { fruit.remove(); burst.remove(); });
  }, () => {
    runHaptic('finish');
    runSound('finish');
    setStopping(false);
    setTiltControls(false);
    setCourse(undefined);
    setScreen('home');
    reloadProfile();
  });
  const { turn, steer, jump, turnBack } = runner;
  useEffect(() => {
    if (screen !== 'run') return;
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (!['arrowleft','arrowright','arrowup','arrowdown','a','d','w','s',' '].includes(key)) return;
      const target = event.target;
      if (target instanceof HTMLElement &&
          (target.closest('input,textarea,select') || (key === ' ' && target.closest('button')))) return;
      event.preventDefault();
      if (event.repeat) return;
      if (key === 'a' || key === 'arrowleft') turn(-1);
      else if (key === 'd' || key === 'arrowright') turn(1);
      else if (key === 's' || key === 'arrowdown') turnBack();
      else jump();
    };
    const telegram = window.Telegram?.WebApp;
    telegram?.disableVerticalSwipes?.();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      telegram?.enableVerticalSwipes?.();
    };
  }, [screen, turn, jump, turnBack]);

  const enableTilt = async () => {
    if (tiltControls) { setTiltControls(false); setControlsNote(''); return; }
    const sensor = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
    const telegram = window.Telegram?.WebApp;
    const native = !browserTilt.current && telegram?.isVersionAtLeast?.('8.0') && telegram.DeviceOrientation && telegram.onEvent && telegram.offEvent;
    try {
      if (!native && (!sensor || (sensor.requestPermission && await sensor.requestPermission() !== 'granted'))) {
        setControlsNote('Tilt is unavailable. Swipe or use A / D.');
        return;
      }
      setTiltControls(true);
      setControlsNote('Hold your phone level to calibrate tilt.');
    } catch { setControlsNote('Tilt is unavailable. Swipe or use A / D.'); }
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
      if (next !== zone) {
        zone = next;
        steer(1 + zone);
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
  }, [screen, course, tiltControls, steer]);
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
    setTiltControls(false);
    if (!runner.state || runner.issue || stopping) {
      startEpoch.current++;
      setStopping(false);
      setCourse(undefined);
      open('home');
      reloadProfile();
      return;
    }
    setStopping(true);
    runner.stop();
  };
  const useDefaultCourse = () => {
    startEpoch.current++;
    setCourseNote('Running in Kadıköy. Allow location access to run near you next time.');
    setCourse(defaultCourse);
  };
  const startRun = async () => {
    fullscreen();
    const epoch = ++startEpoch.current;
    setReward(undefined);
    setStopping(false);
    setCourse(undefined);
    setControlsNote('');
    setPitch(68);
    setCourseNote('Finding streets near you…');
    void unlockRunSound().then(() => runSound('start'));
    runHaptic('start');
    browserTilt.current = false;
    void enableTilt();
    open('run');
    const position = await locateNeighborhood();
    if (startEpoch.current !== epoch) return;
    if (!position) { useDefaultCourse(); return; }
    let wait: number | undefined;
    const nearby = await Promise.race([
      neighborhoodCourse(position).catch(() => undefined),
      new Promise<undefined>(resolve => { wait = window.setTimeout(() => resolve(undefined), 4700); }),
    ]);
    if (wait !== undefined) window.clearTimeout(wait);
    if (startEpoch.current !== epoch) return;
    if (nearby) {
      setCourse(nearby);
      setCourseNote('');
    } else useDefaultCourse();
  };
  const total = Object.values(profile?.peppers ?? {}).reduce((sum, amount) => sum + (amount ?? 0), 0);

  const audioButton = <button className="telegram-audio" type="button" onClick={() => {
    const next = !muted;
    setMuted(next);
    setRunSound(!next);
    if (!next) void unlockRunSound().then(() => runSound('start'));
  }} aria-label={muted ? 'Enable sound' : 'Mute sound'}>{muted ? <VolumeX size={19} /> : <Volume2 size={19} />}</button>;

  return <main className="telegram-shell" data-screen={screen} style={{ '--runner-backdrop': `url("${valley}")` } as React.CSSProperties}>
    <div className="telegram-content">
      <header className="telegram-header">
        <div className="telegram-brand"><Footprints size={19} /> <span>Chili<em>Run</em></span></div>
        <button type="button" className="telegram-credits-toggle" onClick={() => {
          if (screen === 'credits') open(previousScreen.current);
          else {
            previousScreen.current = screen;
            open('credits');
          }
          window.scrollTo(0, 0);
        }}>
          {screen === 'credits' ? <><ArrowLeft size={15} /> Back</> : 'Credits'}
        </button>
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
        <div className="telegram-stats">
            <span>Best distance <strong>{formatDistance(profile.player.bestMM)}</strong></span>
            <span>Peppers in my bag <strong>{total}</strong></span>
          </div>
          <button className="telegram-primary" onClick={() => void startRun()}>
            <Play size={19} fill="currentColor" /> Start run
          </button>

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

      {profile && screen === 'run' && <section className="telegram-game">
        {course && <RunTrack course={course} lane={runner.lane} pitch={pitch} latest={runner.latest} jumpAt={runner.jumpAt}
          pickupOrigin={pickupOrigin} turn={runner.turn} jump={runner.jump} turnBack={runner.turnBack} />}
        <div className="telegram-claim-layer" ref={effects} aria-hidden="true" />
        <div className="telegram-run-hud">
          <div><Footprints size={18} /> <strong>{formatDistance(runner.state?.mm ?? 0)}</strong></div>
          <div ref={bag} aria-label="Peppers collected">
            {reward ? <img src={getFruitBadge(reward.variety)} alt={PEPPERS[reward.variety].name} /> : <Gift size={18} />}
            <strong>{runner.state?.collected ?? 0}</strong>
          </div>
          <button className="telegram-tilt" type="button" aria-label="Tilt controls" aria-pressed={tiltControls} onClick={() => void enableTilt()}><Smartphone size={17} /></button>
          {audioButton}
          <button className="telegram-stop" onClick={leaveRun} aria-label="Finish run"><Square size={17} fill="currentColor" /></button>
        </div>
        {(!course || runner.issue) && <div className="telegram-run-setup">
          <strong>{course ? runner.issue : courseNote}</strong>
          <div>{course ? <button type="button" onClick={runner.reconnect}>Reconnect</button>
            : <button type="button" onClick={useDefaultCourse}>Run in Kadıköy now</button>}</div>
        </div>}
        <div className="telegram-run-note" role="status">
          {stopping ? 'Saving your run…' : runner.issue || controlsNote || courseNote || 'Swipe to steer · Swipe up to jump'}
        </div>
        <div className="telegram-controls">
          <button {...press(() => runner.turn(-1))} aria-label="Move left"><ArrowLeft /></button>
          <button {...press(runner.turnBack)} aria-label="Turn back"><RotateCcw size={20} /></button>
          <button {...press(runner.jump)} aria-label="Jump"><ArrowUp /></button>
          <button {...press(() => runner.turn(1))} aria-label="Move right"><ArrowRight /></button>
        </div>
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
            void unlockRunSound().then(() => runSound('pepper'));
          }} />
          <button className="telegram-primary telegram-packet-action" type="button" onClick={() => void buildPacket()}
            disabled={sending || !variety || !profile.peppers[variety]}>
            <Gift size={18} /> {sending ? 'Creating invite…' : variety ? 'Send ' + PEPPERS[variety].name : 'Choose a pepper'}
          </button>
          {packetLink && <button className="telegram-secondary" onClick={() => void share(packetLink, 'I sent you a pepper in ChiliRun 🌶️')}><Send size={17} /> Share Pepper Invite</button>}
        </>}
      </section>}

      {profile && screen !== 'run' && <nav className="telegram-nav" aria-label="Main menu">
        <button aria-current={screen === 'home' ? 'page' : undefined} onClick={() => open('home')}><Footprints /> Run</button>
        <button aria-current={screen === 'peppers' ? 'page' : undefined} onClick={() => { open('peppers'); reloadProfile(); }}><Gift /> Peppers</button>
        <button aria-current={screen === 'rank' ? 'page' : undefined} onClick={() => open('rank')}><Trophy /> Rankings</button>
        <button aria-current={screen === 'invite' ? 'page' : undefined} onClick={() => open('invite')}><Gift /> Invite</button>
      </nav>}
    </div>
  </main>;
}
