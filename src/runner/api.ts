import type { PepperVariety } from '../game/peppers';

export interface Player { id: string; name: string; photo: string; bestMM: number; totalMM: number; bestScore: number; earned: number }
export type Character = 'sumo' | 'sheikh' | 'athlete' | 'bald' | 'mei' | 'blonde' | 'noor' | 'mali' | 'max';
export interface Checkpoint { lng: number; lat: number; heading: number; id?: string; mm?: number; reverse?: boolean }
export interface Experience { collected: number; days: number; xp: number }
export interface DuelState {
  stats: Experience;
  paid: boolean;
  opponent: string;
  phase: 'waiting' | 'countdown' | 'racing' | 'done';
  remainingMS: number;
  mm: number;
  boost: boolean;
  result?: 'won' | 'lost' | 'cancelled';
}
export interface Daily { day: string; mm: number; peppers: number }
export interface Obstacle { at: number; kind: 'jump' | 'slide' | 'dodge'; mask: number }
export interface Profile {
  daily?: Daily;
  character?: Character;
  stats: Experience;
  checkpoint?: Checkpoint;
  player: Player;
  peppers: Partial<Record<PepperVariety, number>>;
  referralLink: string;
  referrals: number;
  referredPlayers: Player[];
  flags: { pepperPackets: boolean };
  token?: string;
  notice?: string;
}
export interface Drop {
  kind?: 'regular' | 'magnet' | 'gold' | 'rare' | 'double' | 'bonus';
  lift?: number;
  points?: number;
  number: number; at: number; lane: number; high: boolean; variety: PepperVariety }
export interface RunPose { lng: number; lat: number; heading: number; air: number; slide?: number }
export interface NearbyRunner extends RunPose { character: Character; id: string; running: boolean }
export type Hunter = 'wolf' | 'bear' | 'lion' | 'dinosaur' | 'reaper' | 'dragon' | 'snake';
export interface RunState {
  sharedKM?: number;
  shareUntilMM?: number;
  hunter?: Hunter;
  chaseMM?: number;
  caughtMS?: number;
  score: number;
  combo: number;
  hits: number;
  slideMS: number;
  slideDuration: number;
  stumbleMS: number;
  magnetMS: number;
  doubleMS: number;
  radius: number;
  daily: Daily;
  dailyBonus?: number;
  obstacles?: Obstacle[];
  duel?: DuelState;
  id: string;
  sequence: number;
  mm: number;
  lane: number;
  limitMM: number;
  routeMM: number;
  reverse: boolean;
  speedMM: number;
  jumpRemainingMS: number;
  drops: Drop[];
  eligible: number[];
  claimed: Drop[];
  collected: number;
  closed: boolean;
  nearby?: NearbyRunner[];
}
export interface Reply { state?: RunState; error?: string }
export interface TelegramApp {
  initData: string;
  ready(): void;
  expand(): void;
  isActive?: boolean;
  isFullscreen?: boolean;
  requestFullscreen?(): void;
  disableVerticalSwipes?(): void;
  enableVerticalSwipes?(): void;
  openTelegramLink(url: string): void;
  openLink?(url: string): void;
  isVersionAtLeast?(version: string): boolean;
  onEvent?(event: 'deviceOrientationChanged' | 'activated' | 'deactivated', callback: () => void): void;
  offEvent?(event: 'deviceOrientationChanged' | 'activated' | 'deactivated', callback: () => void): void;
  DeviceOrientation?: {
    isStarted: boolean;
    beta: number;
    gamma: number;
    start(options: { refresh_rate: number; need_absolute: boolean }, callback: (started: boolean) => void): void;
    stop(): void;
  };
  HapticFeedback?: {
    impactOccurred(style: 'light' | 'medium' | 'heavy'): void;
    selectionChanged?(): void;
    notificationOccurred?(type: 'success' | 'warning' | 'error'): void;
  };
  LocationManager?: {
    isLocationAvailable: boolean;
    init(callback: () => void): void;
    getLocation(callback: (fix: { latitude: number; longitude: number; horizontal_accuracy: number | null } | null) => void): void;
    openSettings?(): void;
  };
}
declare global {
  interface Window { Telegram?: { WebApp: TelegramApp } }
}
let telegramScript: Promise<TelegramApp | undefined> | undefined;

export function telegramApp() {
  if (window.Telegram?.WebApp) return Promise.resolve(window.Telegram.WebApp);
  return telegramScript ??= new Promise(resolve => {
    const script = document.createElement('script');
    script.src = 'https://telegram.org/js/telegram-web-app.js?62';
    script.onload = () => resolve(window.Telegram?.WebApp);
    script.onerror = () => {
      script.remove();
      telegramScript = undefined;
      resolve(undefined);
    };
    document.head.append(script);
  });
}

const sessionKey = 'habafarm-run-session';
export function savedToken() {
  try { return sessionStorage.getItem(sessionKey) || ''; } catch { return ''; }
}
export function saveToken(token: string) {
  try { if (token) sessionStorage.setItem(sessionKey, token); else sessionStorage.removeItem(sessionKey); } catch { /* Telegram can deny storage. */ }
}
export async function call<T>(path: string, token: string, body?: object): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(8000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || 'The server is unavailable.');
  return result as T;
}
