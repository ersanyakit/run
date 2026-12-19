import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, LocateFixed, MapPin, Search, X } from 'lucide-react';
import cityArt from '../assets/images/region-navigator/location-city-corporate.avif';
import districtArt from '../assets/images/region-navigator/location-district-corporate.avif';
import neighborhoodArt from '../assets/images/region-navigator/location-neighborhood-corporate.avif';
import streetArt from '../assets/images/region-navigator/location-street-corporate.avif';
import buildingArt from '../assets/images/region-navigator/location-building-corporate.avif';
import turkeyFlag from '../assets/images/region-navigator/tr.svg';
import { ADDRESS_LEVELS, listAtlasCountries, loadRegionParcel, searchRegions, type AddressLevel, type AddressOption, type AddressSelection, type RegionSearchResult } from '../game/regionSearch';
import { isTurkeyProvinceId, type FarmPlacementPreview } from '../game/farmFootprint';
import { WORLD_HUBS, type WorldHub } from '../game/worldMap';
import './RegionSearchPanel.css';

const LEVEL_LABELS: Record<AddressLevel, string> = {
  country: 'Ülke', city: 'İl / bölge', district: 'İlçe / alt bölge',
  neighborhood: 'Mahalle / köy', street: 'Cadde / sokak', building: 'Bina / kapı numarası',
};
const ADDRESS_GROUPS: AddressLevel[][] = [['country'], ['city']];
const ADDRESS_ART = { city: cityArt, district: districtArt, neighborhood: neighborhoodArt, street: streetArt, building: buildingArt };
const ALPHABET = [...'ABCÇDEFGĞHIİJKLMNOÖPQRSŞTUÜVWXYZ'];
const normalize = (value: string) => value.toLocaleLowerCase('tr').normalize('NFD')
  .replace(/\p{Diacritic}/gu, '').replaceAll('ı', 'i');

function AddressIcon({ level, country }: { level: AddressLevel; country: string }) {
  if (level !== 'country') return <img className="navigator-art" src={ADDRESS_ART[level]} alt="" width="32" height="32" />;
  if (country === 'TR' || country === 'N-TUR') return <img className="navigator-art" src={turkeyFlag} alt="" width="32" height="32" />;
  return <MapPin className="navigator-art" size={30} aria-hidden="true" />;
}

function regionActionLabel(place: RegionSearchResult) {
  if (isTurkeyProvinceId(place.boundaryId)) return 'İlin tamamını seç';
  return place.boundaryId?.startsWith('N-') ? 'Ülkenin tamamını seç' : 'Bölgenin tamamını seç';
}

export function RegionSearchPanel({ address, onAddressChange, onChoose, onChooseRegion, onClose }: {
  address: AddressSelection;
  onAddressChange: (address: AddressSelection) => void;
  onChoose: (place: WorldHub) => void;
  onChooseRegion: (preview: FarmPlacementPreview, signal: AbortSignal) => Promise<string | undefined>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [step, setStep] = useState<AddressLevel | null>(null);
  const [filter, setFilter] = useState('');
  const [letter, setLetter] = useState('');
  const [countries, setCountries] = useState<AddressOption[]>([]);
  const [results, setResults] = useState<RegionSearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadingBoundary, setLoadingBoundary] = useState(false);
  const [error, setError] = useState('');
  const queryInput = useRef<HTMLInputElement>(null);
  const detailInput = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const title = step ? LEVEL_LABELS[step] : 'Konuma git';
  const selected = ADDRESS_LEVELS.map(level => address[level]).filter(Boolean);
  const destination = selected.at(-1)?.place;
  const regionDestination = address.city?.place ?? address.country.place;
  const isCountryPicker = step === 'country';
  const countryRows = isCountryPicker ? countries.filter(option => normalize(`${option.name} ${option.id}`).includes(normalize(filter.trim())))
    .sort((a, b) => a.name.localeCompare(b.name, 'tr')) : [];
  const detailRows: AddressOption[] = isCountryPicker ? countryRows.filter(option => !letter || option.name.toLocaleUpperCase('tr').startsWith(letter))
    : (results ?? []).map(place => ({ id: place.id, name: place.name, place }));

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!isCountryPicker) return;
    const controller = new AbortController();
    void listAtlasCountries(controller.signal).then(value => {
      if (!controller.signal.aborted) setCountries(value);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Zincirdeki ülke kataloğu okunamadı.');
    });
    return () => controller.abort();
  }, [isCountryPicker]);
  useEffect(() => { if (step) detailInput.current?.focus({ preventScroll: true }); }, [step]);

  function resetResults() {
    request.current?.abort();
    setBusy(false);
    setLoadingBoundary(false);
    setResults(null);
    setError('');
  }

  function showStep(level: AddressLevel | null) {
    resetResults();
    setStep(level);
    setFilter('');
    setLetter('');
  }

  async function run(action: (signal: AbortSignal) => Promise<void>, errorMessage: string, boundary = false) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setLoadingBoundary(boundary);
    setError('');
    if (!boundary) setResults(null);
    try {
      await action(controller.signal);
    } catch {
      if (!controller.signal.aborted) setError(errorMessage);
    } finally {
      if (!controller.signal.aborted) {
        setBusy(false);
        setLoadingBoundary(false);
      }
    }
  }

  function chooseRegion(place: RegionSearchResult) {
    void run(async signal => {
      const preview = await loadRegionParcel(place, signal);
      if (signal.aborted) return;
      if (!preview) {
        setError('Bu bölge için kullanılabilir sınır verisi bulunamadı.');
        return;
      }
      const selectionError = await onChooseRegion(preview, signal);
      if (signal.aborted) return;
      if (selectionError) setError(selectionError);
      else onClose();
    }, 'Bölge sınırı veya arazi verisi yüklenemedi. Tekrar deneyebilirsiniz.', true);
  }

  function submitSearch(value: string, country?: string, provinceOnly = false) {
    if (value.trim().length < (provinceOnly ? 1 : 3) || busy) return;
    void run(async signal => {
      const places = await searchRegions(value, signal, country, provinceOnly);
      if (!signal.aborted) setResults(places);
    }, 'Adres arama servisine ulaşılamıyor. Tekrar deneyebilirsiniz.');
  }

  function handleDetailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!step || !filter.trim() || isCountryPicker) return;
    const parents = ADDRESS_LEVELS.slice(1, ADDRESS_LEVELS.indexOf(step)).reverse().map(level => address[level]?.name);
    const head = step === 'building' ? `${filter.trim()} ${parents.shift() ?? ''}`.trim() : filter.trim();
    const addressQuery = [head, ...parents].filter(Boolean).join(', ');
    submitSearch(addressQuery, address.country.id, step === 'city');
  }

  function chooseAddress(option?: AddressOption) {
    if (!step) return;
    if (option?.id !== address[step]?.id) {
      const updated = { ...address };
      for (const level of ADDRESS_LEVELS.slice(ADDRESS_LEVELS.indexOf(step))) delete updated[level];
      if (option) updated[step] = option;
      onAddressChange(updated);
    }
    showStep(null);
  }

  function locate() {
    if (!navigator.geolocation) {
      setError('Tarayıcınız konumu desteklemiyor.');
      return;
    }
    void run(async signal => {
      const { coords } = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 12_000 });
      });
      if (!signal.aborted) onChoose({ id: 'custom', name: 'Konumunuz', lat: coords.latitude, lng: coords.longitude, zoom: 17 });
    }, 'Konum alınamadı. Tarayıcı iznini kontrol edebilir veya adres arayabilirsiniz.');
  }

  const feedback = busy ? (loadingBoundary ? 'Bölge sınırı ve ekim alanı hazırlanıyor…' : 'Konum aranıyor…')
    : error || (results && !results.length ? 'Bu adres için sonuç bulunamadı.' : '');
  const selectionLabel = selected.map(option => option?.name).reverse().join(' · ');
  const attribution = <a className="navigator-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap katkıda bulunanlar</a>;

  return (
    <>
      <header>
        <div className="map-navigator-heading">
          {step && <button type="button" className="map-navigator-back" aria-label="Adres seçimine dön" onClick={() => showStep(null)}><ChevronLeft aria-hidden="true" /></button>}
          <h2 id="farm-region-search-title">{title}</h2>
        </div>
        <button type="button" className="map-navigator-close" aria-label="Konum arama penceresini kapat" title="Kapat" onClick={onClose}><X aria-hidden="true" /></button>
      </header>
      <div className="map-navigator-body">
        {step ? (
          <div className="alphabetical-location-list">
            <form className="map-address-search alphabetical-location-tools" role="search" aria-label={title} onSubmit={handleDetailSubmit}>
              <label className="ui-search">
                <Search aria-hidden="true" />
                <input ref={detailInput} className="ui-input-bare" type="search" aria-label="Kayıtlarda ara" placeholder="Kayıtlarda ara…" value={filter}
                  onChange={event => { resetResults(); setLetter(''); setFilter(event.currentTarget.value); }} />
              </label>
              {!isCountryPicker && <button type="submit" className="ds-button ds-button-primary" disabled={!filter.trim() || busy}>Ara</button>}
            </form>
            {(isCountryPicker || results) && <p className="location-index-count" aria-live="polite">{detailRows.length} sonuç</p>}
            <div className={isCountryPicker ? 'location-index-body' : undefined}>
              <div className="settings-group">
                {!isCountryPicker && <button type="button" className="settings-row" onClick={() => chooseAddress()}>
                  <AddressIcon level={step} country={address.country.id} /><span>Seçim yok</span>
                </button>}
                {detailRows.map(option => (
                  <button key={option.id} type="button" className="settings-row" aria-pressed={address[step]?.id === option.id} onClick={() => chooseAddress(option)}>
                    <AddressIcon level={step} country={option.id} /><span>{option.name}{option.place?.context && <small>{option.place.context}</small>}</span>
                    <i className="navigator-radio" aria-hidden="true" />
                  </button>
                ))}
              </div>
              {isCountryPicker && <aside className="location-alphabet-rail">
                <nav className="location-alphabet" aria-label="Baş harfe göre filtrele">
                  <button type="button" aria-pressed={!letter} onClick={() => setLetter('')}>Tümü</button>
                  {ALPHABET.filter(initial => countryRows.some(option => option.name.toLocaleUpperCase('tr').startsWith(initial))).map(initial => (
                    <button key={initial} type="button" aria-pressed={letter === initial} onClick={() => setLetter(initial)}>{initial}</button>
                  ))}
                </nav>
              </aside>}
            </div>
          </div>
        ) : (
          <>
            <form className="map-address-search" role="search" aria-label="Adres veya yer ara"
              onSubmit={event => { event.preventDefault(); submitSearch(query); }}>
              <label className="ui-search">
                <Search aria-hidden="true" />
                <input ref={queryInput} type="search" className="ui-input-bare" aria-label="Adres veya yer ara" placeholder="Adres veya yer ara" maxLength={300} value={query}
                  onChange={event => { resetResults(); setQuery(event.currentTarget.value); }} />
                {query && <button type="button" aria-label="Temizle" onClick={() => { resetResults(); setQuery(''); queryInput.current?.focus(); }}><X size={18} aria-hidden="true" /></button>}
              </label>
              <button type="submit" className="ds-button ds-button-primary" disabled={query.trim().length < 3 || busy}>Ara</button>
            </form>
            <button type="button" className="map-location-action" disabled={busy} onClick={locate}><LocateFixed aria-hidden="true" /> Mevcut konumuma git</button>
            <details className="map-navigator-shortcuts">
              <summary>Harita kısayolları</summary>
              <div className="settings-group">
                {WORLD_HUBS.map(hub => (
                  <button key={hub.id} type="button" className="settings-row" disabled={busy} onClick={() => onChoose(hub)}>
                    <MapPin className="navigator-art" size={24} aria-hidden="true" />
                    <span>{hub.name}</span>
                  </button>
                ))}
              </div>
            </details>
            <h3>Ülke ve adres seç</h3>
            <div className="map-address-groups">
              {ADDRESS_GROUPS.filter(group => group[0] !== 'street' || address.country.id === 'TR').map(group => (
                <div className="settings-group" key={group[0]}>
                  {group.map(level => {
                    const index = ADDRESS_LEVELS.indexOf(level);
                    return <button type="button" className="settings-row" key={level} disabled={index > 1 && !address[ADDRESS_LEVELS[index - 1]]} onClick={() => showStep(level)}>
                      <AddressIcon level={level} country={address.country.id} />
                      <span>{LEVEL_LABELS[level]}</span>
                      <small>{address[level]?.name ?? (level === 'street' || level === 'building' ? 'İsteğe bağlı' : 'Seçiniz')}</small>
                      <ChevronRight aria-hidden="true" />
                    </button>;
                  })}
                </div>
              ))}
            </div>
            {results && results.length > 0 && <div className="map-place-results" aria-label="Arama sonuçları">
              {results.map(place => <div className="map-place-result" key={place.id}>
                <button type="button" disabled={busy} onClick={() => onChoose(place)}>
                  <MapPin aria-hidden="true" /><span>{place.name}{place.context ? `, ${place.context}` : ''}</span>
                </button>
                {place.boundaryId && <button type="button" className="ds-button ds-button-secondary" disabled={busy}
                  aria-label={`${place.name} · ${regionActionLabel(place)}`} onClick={() => chooseRegion(place)}>{regionActionLabel(place)}</button>}
              </div>)}
            </div>}
          </>
        )}
        {feedback && <p className="navigator-status" role="status">{feedback}</p>}
      </div>
      {!step && <footer className="map-navigator-footer">
        <div className="navigator-footer-info">
          <span title={selectionLabel}>{selectionLabel}</span>
          {attribution}
        </div>
        <div className="navigator-footer-actions">
          <button type="button" className={`ds-button ${regionDestination?.boundaryId ? 'ds-button-secondary' : 'ds-button-primary'}`} disabled={busy}
            onClick={() => destination ? onChoose(destination) : submitSearch(address.country.name, address.country.id)}>Seçilen konuma git</button>
          {regionDestination?.boundaryId && <button type="button" className="ds-button ds-button-primary" disabled={busy}
            aria-label={`${regionDestination.name} · ${regionActionLabel(regionDestination)}`} onClick={() => chooseRegion(regionDestination)}>{regionActionLabel(regionDestination)}</button>}
        </div>
      </footer>}
      {step && attribution}
    </>
  );
}
