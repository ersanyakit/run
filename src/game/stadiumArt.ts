import arena from '../assets/images/stadium/arena.webp';
import { STADIUM_TEAMS } from './stadiumTeams';

const sprites = new Map<number, Promise<string>>();
let artwork: Promise<HTMLImageElement> | undefined;

function loadArena() {
  artwork ??= new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = arena;
  });
  return artwork;
}

function rgb(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

export function stadiumSprite(id = 0) {
  const existing = sprites.get(id);
  if (existing) {
    sprites.delete(id);
    sprites.set(id, existing);
    return existing;
  }
  const team = STADIUM_TEAMS[id - 1];
  const primary = rgb(team?.primary ?? '#a67046');
  const secondary = rgb(team?.secondary ?? '#f4dba2');
  const sprite = loadArena().then(image => {
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return arena;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const { data } = pixels;
    for (let index = 0; index < data.length; index += 4) {
      if (!data[index + 3]) continue;
      const r = data[index];
      const g = data[index + 1];
      const b = data[index + 2];
      // Tint the keyed paint only. Keep the turf, stone, steel and alpha intact.
      const isPrimary = r > g * 1.4 && b > g * 1.28 && r > b * 1.15;
      const isSecondary = g > r * 1.47 && b > r * 1.7 && b > g * 0.93;
      if (!isPrimary && !isSecondary) continue;
      const color = isPrimary ? primary : secondary;
      const light = Math.max(r, g, b) / 255;
      const highlight = Math.min(r, g, b) * light * 0.34;
      for (let channel = 0; channel < 3; channel++) {
        data[index + channel] = color[channel] * (0.27 + light * 0.77) + highlight;
      }
    }
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL('image/webp', 0.92);
  }).catch(() => {
    artwork = undefined;
    sprites.delete(id);
    return '';
  });
  const oldest = sprites.keys().next().value;
  if (sprites.size >= 16 && oldest !== undefined) sprites.delete(oldest);
  sprites.set(id, sprite);
  return sprite;
}
