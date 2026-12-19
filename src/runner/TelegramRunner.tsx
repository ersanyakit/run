import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleUserRound, Footprints, Gift, Play, Send, Square, Trophy } from 'lucide-react';
import valley from '../assets/images/landing/pepper-valley.avif';
import { getFruitBadge } from '../game/cropArt';
import { PepperVariety, PEPPERS } from '../game/peppers';
import { featureFlags } from '../featureFlags';
import { call, savedToken, saveToken, telegramApp, type Drop, type Player, type Profile } from './api';
import { RunTrack } from './RunTrack';
import { useRunner } from './useRunner';
import './runner.css';

type Screen = 'home' | 'run' | 'rank' | 'invite';
const formatDistance = (mm: number) => new Intl.NumberFormat('tr-TR', {maximumFractionDigits:0}).format(mm / 1000) + ' m';
const pepperKinds = Object.values(PepperVariety);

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
  const [status, setStatus] = useState('Telegram oturumu açılıyor…');
  const [notice, setNotice] = useState('');
  const [screen, setScreen] = useState<Screen>('home');
  const [board, setBoard] = useState<Player[]>([]);
  const [boardStatus, setBoardStatus] = useState('');
  const [reward, setReward] = useState<Drop>();
  const [variety, setVariety] = useState<PepperVariety>(PepperVariety.Kapia);
  const [count, setCount] = useState(1);
  const [packetLink, setPacketLink] = useState('');
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);

  const signIn = useCallback(async () => {
    setStatus('Telegram oturumu açılıyor…');
    const telegram = await telegramApp();
    telegram?.ready();
    telegram?.expand();
    if (!telegram?.initData) {
      setStatus('Koşuya katılmak için oyunu Telegram üzerinden aç.');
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
      setStatus(error instanceof Error ? error.message : 'Telegram girişi tamamlanamadı.');
    }
  }, []);
  useEffect(() => { void signIn(); }, [signIn]);

  const reloadProfile = useCallback(() => {
    if (!token) return;
    void call<Profile>('me', token).then(setProfile).catch(() => {
      setNotice('Profil güncellenemedi. Tekrar dene.');
    });
  }, [token]);

  const runner = useRunner(token, screen === 'run' && !!token, drop => {
    setReward(drop);
    window.Telegram?.WebApp.HapticFeedback?.impactOccurred('light');
  }, () => {
    setStopping(false);
    setScreen('home');
    reloadProfile();
  });
  const { turn } = runner;
  useEffect(() => {
    if (screen !== 'run') return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      if (!event.repeat) turn(event.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, turn]);

  useEffect(() => {
    if (screen !== 'rank' || !token) return;
    let current = true;
    setBoardStatus('Sıralama yükleniyor…');
    void call<{ players: Player[] }>('leaderboard', token).then(result => {
      if (!current) return;
      setBoard(result.players);
      setBoardStatus(result.players.length ? '' : 'Henüz sıralamada kimse yok.');
    }).catch(() => { if (current) setBoardStatus('Sıralama yüklenemedi.'); });
    return () => { current = false; };
  }, [screen, token]);

  const share = async (link: string, text: string) => {
    const url = 'https://t.me/share/url?' + new URLSearchParams({ url: link, text }).toString();
    const telegram = await telegramApp();
    if (telegram?.openTelegramLink) telegram.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  };
  const buildPacket = async () => {
    if (!profile || sending) return;
    setSending(true);
    setNotice('');
    try {
      const result = await call<{ link: string }>('pepper-invites', token, { variety, count });
      setPacketLink(result.link);
      reloadProfile();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Biber daveti hazırlanamadı.'); }
    finally { setSending(false); }
  };
  const open = (next: Screen) => { setNotice(''); setScreen(next); };
  const leaveRun = () => {
    if (!runner.state || runner.issue || stopping) {
      setStopping(false);
      open('home');
      reloadProfile();
      return;
    }
    setStopping(true);
    runner.stop();
  };
  const owned = profile?.peppers[variety] ?? 0;
  const total = Object.values(profile?.peppers ?? {}).reduce((sum, amount) => sum + (amount ?? 0), 0);

  return <main className="telegram-shell" data-screen={screen} style={{ '--runner-backdrop': `url("${valley}")` } as React.CSSProperties}>
    <div className="telegram-content">
      <header className="telegram-header">
        <div className="telegram-brand"><Footprints size={19} /> HABAFARM <em>RUN</em></div>
        {profile && <div className="telegram-identity"><Avatar player={profile.player} /><span>{profile.player.name}</span></div>}
      </header>

      {!profile && <section className="telegram-card telegram-entry">
        <p className="telegram-kicker">Biber parkuru</p>
        <h1>Hadi koş.</h1>
        <p role="status">{status}</p>
        <a className="telegram-primary" href="https://t.me/chilirun_bot?start=run"><Send size={17} /> Telegram’da aç</a>
        <button className="telegram-plain" onClick={() => void signIn()}>Tekrar dene</button>
      </section>}

      {profile && notice && <p className="telegram-notice" role="status">{notice}</p>}

      {profile && screen === 'home' && <>
        <section className="telegram-card telegram-home">
          <p className="telegram-kicker">Biber parkuru</p>
          <h1>Koş.<br /><em>Biberleri topla.</em></h1>
          <div className="telegram-stats">
            <span>En iyi mesafe <strong>{formatDistance(profile.player.bestMM)}</strong></span>
            <span>Çantamdaki biber <strong>{total}</strong></span>
          </div>
          <button className="telegram-primary" onClick={() => {
            setReward(undefined); setStopping(false); open('run');
          }}><Play size={19} fill="currentColor" /> Koşuya başla</button>
        </section>
        <section className="telegram-card telegram-inventory">
          <h2>Biberlerim</h2>
          <div className="telegram-grid">
            {pepperKinds.map(kind => <div key={kind} title={PEPPERS[kind].name}>
              <img src={getFruitBadge(kind)} alt={PEPPERS[kind].name} />
              <strong>{profile.peppers[kind] ?? 0}</strong>
            </div>)}
          </div>
        </section>
      </>}

      {profile && screen === 'run' && <section className="telegram-game">
        <RunTrack lane={runner.lane} latest={runner.latest} turn={runner.turn} />
        <div className="telegram-run-hud">
          <div><Footprints size={18} /> <strong>{formatDistance(runner.state?.mm ?? 0)}</strong></div>
          <div><img src={getFruitBadge(PepperVariety.Kapia)} alt="" /> <strong>{runner.state?.collected ?? 0}</strong></div>
          <button className="telegram-stop" onClick={leaveRun} aria-label="Koşuyu bitir"><Square size={17} fill="currentColor" /></button>
        </div>
        {reward && <div className="telegram-pickup" key={reward.number} aria-label="Bir biber toplandı">
          <img src={getFruitBadge(reward.variety)} alt="" /><strong>+1</strong>
        </div>}
        <div className="telegram-run-note" role="status">
          {stopping ? 'Koşu kaydediliyor…' : runner.issue || (!runner.state ? 'Parkur hazırlanıyor…' : 'Şerit değiştirmek için kaydır')}
        </div>
        <div className="telegram-controls">
          <button onClick={() => runner.turn(-1)} aria-label="Sola geç"><ArrowLeft /></button>
          <button onClick={() => runner.turn(1)} aria-label="Sağa geç"><ArrowRight /></button>
        </div>
      </section>}

      {profile && screen === 'rank' && <section className="telegram-card telegram-table">
        <h1>Lider tablosu</h1>
        <p>En uzun tek koşuya göre sıralanır.</p>
        {boardStatus && <p role="status">{boardStatus}</p>}
        <ol>{board.map((player, index) => <li key={player.id} data-self={player.id === profile.player.id}>
          <span>{index + 1}</span><Avatar player={player} /><strong>{player.name}</strong><span>{formatDistance(player.bestMM)}</span>
        </li>)}</ol>
      </section>}

      {profile && screen === 'invite' && <section className="telegram-card telegram-invite">
        <p className="telegram-kicker">Arkadaşlarınla koş</p>
        <h1>Biber Daveti</h1>
        <p>{profile.referrals} kişi davetinle katıldı.</p>
        <button className="telegram-secondary" onClick={() => void share(profile.referralLink, 'HABAFARM RUN’da bana katıl!')}><Send size={17} /> Davet bağlantımı paylaş</button>
        {featureFlags.pepperInvites && profile.flags.pepperPackets && <>
          <hr />
          <h2>Biber paketi gönder</h2>
          <p>Çantandaki biberlerden paylaş. Her arkadaşın paketten bir adet alabilir.</p>
          <form onSubmit={event => { event.preventDefault(); void buildPacket(); }}>
            <label>Biber çeşidi
              <select value={variety} onChange={event => { setVariety(event.target.value as PepperVariety); setCount(1); }}>
                {pepperKinds.map(kind => <option key={kind} value={kind}>{PEPPERS[kind].name} · {profile.peppers[kind] ?? 0}</option>)}
              </select>
            </label>
            <label>Adet<input type="number" min={1} max={Math.min(owned,20)} value={count} onChange={event => setCount(Number(event.target.value))} /></label>
            <button className="telegram-primary" disabled={sending || count < 1 || count > Math.min(20, owned)}><Gift size={18} /> Paketi hazırla</button>
          </form>
          {packetLink && <button className="telegram-secondary" onClick={() => void share(packetLink, 'Sana HABAFARM RUN’da bir biber bıraktım 🌶️')}><Send size={17} /> Biber davetini paylaş</button>}
        </>}
      </section>}

      {profile && screen !== 'run' && <nav className="telegram-nav" aria-label="Ana menü">
        <button aria-current={screen === 'home' ? 'page' : undefined} onClick={() => open('home')}><Footprints /> Koşu</button>
        <button aria-current={screen === 'rank' ? 'page' : undefined} onClick={() => open('rank')}><Trophy /> Sıralama</button>
        <button aria-current={screen === 'invite' ? 'page' : undefined} onClick={() => open('invite')}><Gift /> Davet et</button>
      </nav>}
    </div>
  </main>;
}
