import { useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, BookOpen, Globe2, House, Map, Pause, Play, Sprout, Volume2, VolumeX, Wheat } from 'lucide-react';
import settlement from '../assets/images/landing/settlement-key-art.avif';
import settlementMobile from '../assets/images/landing/settlement-key-art-mobile.avif';
import cartography from '../assets/images/landing/cartographers-table.avif';
import cartographyMotion from '../assets/images/landing/cartographers-table-motion.avif';
import harvest from '../assets/images/landing/harvest-still-life.avif';
import './TitleScreen.css';

const STEPS = [
  { icon: Map, title: 'Bölgeni seç', detail: 'Gerçek dünya haritasında bir ülkeyi veya bölgeyi keşfet.' },
  { icon: House, title: 'Köyünü kur', detail: 'Köylülerine hedef ver, ev ve tarla inşa et.' },
  { icon: Wheat, title: 'Hasadını topla', detail: 'On iki biber çeşidinden birini ek ve ürününü envanterinde gör.' },
];

function GameWordmark() {
  return <span className="farm-market-wordmark">
    <span className="farm-market-mark"><Sprout size={19} strokeWidth={1.55} aria-hidden="true" /></span>
    <strong>HABAFARM</strong>
  </span>;
}

function SettlementScene({ moving = false }: { moving?: boolean }) {
  return <picture className="farm-settlement-scene" data-moving={moving} aria-hidden="true">
    <source media="(max-width: 640px)" srcSet={settlementMobile} />
    <img src={settlement} alt="" width="1680" height="945" fetchPriority="high" />
  </picture>;
}

export function LandingScreen({ onLaunch, showGuide }: { onLaunch: () => void; showGuide: boolean }) {
  const [motion, setMotion] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setMotion(!preference.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!showGuide) return;
    const guide = document.getElementById('oyun-rehberi');
    guide?.focus({ preventScroll: true });
    guide?.scrollIntoView();
  }, [showGuide]);

  return (
    <main className="farm-landing" id="baslangic">
      <header className="farm-market-header">
        <div className="farm-market-wrap">
          <a href="#baslangic" aria-label="HABAFARM ana sayfa"><GameWordmark /></a>
          <nav aria-label="Oyun sayfası">
            <a href="#oyun-rehberi" className="farm-market-guide-link" aria-label="Oyun rehberi" title="Oyun rehberi">
              <BookOpen size={17} strokeWidth={1.65} aria-hidden="true" /><span>Oyun rehberi</span>
            </a>
            <button type="button" className="farm-interface-button" onClick={onLaunch}>
              <Play size={16} aria-hidden="true" /> Oyunu aç
            </button>
          </nav>
        </div>
      </header>
      <section className="farm-market-hero" aria-labelledby="landing-title">
        <SettlementScene moving={motion} />
        <div className="farm-market-wrap farm-market-hero-copy">
          <h1 id="landing-title">Dünya haritasında<br />kendi köyünü <em>kur.</em></h1>
          <p>Köylülerini yönet, tarlanı işle ve yetiştirdiğin biberleri hasat et.</p>
          <div className="farm-market-entry">
            <button type="button" className="farm-interface-button" onClick={onLaunch}>
              Oyunu aç <ArrowRight size={19} aria-hidden="true" />
            </button>
            <a href="#oyun-rehberi"><ArrowDown size={17} aria-hidden="true" /> Nasıl oynanır?</a>
          </div>
        </div>
        <button type="button" className="farm-market-motion" onClick={() => setMotion(value => !value)}
          aria-label={motion ? 'Görselleri duraklat' : 'Görselleri oynat'} title={motion ? 'Görselleri duraklat' : 'Görselleri oynat'}>
          {motion ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
        </button>
      </section>
      <section className="farm-market-guide" id="oyun-rehberi" aria-labelledby="landing-guide-title" tabIndex={-1}>
        <div className="farm-market-wrap farm-market-guide-inner">
          <div className="farm-market-guide-image">
            <img src={motion ? cartographyMotion : cartography} alt="Arazilerin işaretlendiği bir harita, pirinç pusula ve bir kasa biber"
              width="900" height="600" loading="lazy" decoding="async" />
          </div>
          <div className="farm-market-guide-copy">
            <h2 id="landing-guide-title">İlk köyün, ilk hasadın.</h2>
            <ol>
              {STEPS.map(({ icon: Icon, title, detail }) => (
                <li key={title}>
                  <Icon size={23} strokeWidth={1.55} aria-hidden="true" />
                  <div><h3>{title}</h3><p>{detail}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>
      <section className="farm-market-harvest" aria-label="Hasat ve envanter">
        <div className="farm-market-wrap">
          <div>
            <h2>Hasadın ambarında.</h2>
            <p>Hasatla deneyim kazan. Ambardan proje desteğine ayırdığın biberleri sonraki hasatta geri al.</p>
            <button type="button" onClick={onLaunch}>Haritayı keşfet <ArrowRight size={17} aria-hidden="true" /></button>
          </div>
          <img src={harvest} alt="Kapia, Jalapeno ve Habanero biberleriyle dolu hasat sepeti" width="1000" height="563" loading="lazy" decoding="async" />
        </div>
      </section>
      <footer className="farm-market-footer">
        <div className="farm-market-wrap">
          <GameWordmark />
          <span><Globe2 size={16} aria-hidden="true" /> Yerel test ağı</span>
        </div>
      </footer>
    </main>
  );
}

export function TitleScreen({ onStart, onWebsite, onGuide, muted, onToggleMute }: {
  onStart: () => void;
  onWebsite: () => void;
  onGuide: () => void;
  muted: boolean;
  onToggleMute: () => void;
}) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, [contenteditable]')) return;
      event.preventDefault();
      onStart();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onStart]);

  const Sound = muted ? VolumeX : Volume2;
  return <main className="farm-title" aria-labelledby="farm-title-name">
    <SettlementScene />
    <header className="farm-title-head">
      <button type="button" onClick={onWebsite}><ArrowLeft size={17} aria-hidden="true" /> Siteye dön</button>
      <button type="button" aria-label="Oyun sesi" aria-pressed={!muted} onClick={onToggleMute}
        title={muted ? 'Sesi aç' : 'Sesi kapat'}><Sound size={19} aria-hidden="true" /></button>
    </header>
    <div className="farm-title-content">
      <div className="farm-title-menu">
        <span className="farm-title-mark"><Sprout size={32} strokeWidth={1.35} aria-hidden="true" /></span>
        <h1 id="farm-title-name">HABAFARM</h1>
        <p>Dünya haritasında köy kurma ve çiftçilik</p>
        <div className="farm-title-actions">
          <button type="button" data-start="true" className="farm-interface-button" onClick={onStart}>
            <Play size={17} aria-hidden="true" /> Oyuna başla <ArrowRight size={19} aria-hidden="true" />
          </button>
          <button type="button" className="farm-title-secondary" onClick={onGuide}>
            <BookOpen size={17} aria-hidden="true" /> Oyun rehberi
          </button>
        </div>
      </div>
    </div>
    <footer className="farm-title-footer"><Globe2 size={15} aria-hidden="true" /> Yerel test ağı · Hardhat</footer>
  </main>;
}
