// Reuse the atlas portrait when switching between the mobile and desktop roster.
const portraits: string[] = [];
const listeners = new Set<() => void>();
export function subscribePortraits(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function villagerPortrait(index: number) {
  return portraits[index];
}
export function samplePortrait(canvas: HTMLCanvasElement, index: number) {
  if (portraits[index]) return;
  const icon = document.createElement('canvas');
  icon.width = icon.height = 66;
  icon.getContext('2d')?.drawImage(canvas, 30, 0, 66, 66, 0, 0, 66, 66);
  portraits[index] = icon.toDataURL();
  listeners.forEach(listener => listener());
}
