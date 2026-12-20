export const scenes = {
  forest: { ground:'#569642', park:'#307f49', road:'#357e84', rim:'#ffe49a', mist:[.37,.77,.74] },
  desert: { ground:'#eeb566', park:'#cb8048', road:'#95593c', rim:'#ffecad', mist:[1,.75,.47] },
  inferno: { ground:'#6c2131', park:'#af3524', road:'#39273c', rim:'#ff903f', mist:[.88,.2,.09] },
  heaven: { ground:'#bae1ee', park:'#8bc8da', road:'#5477ad', rim:'#fff5bc', mist:[.97,.92,1] },
  snow: { ground:'#e5f5ff', park:'#b3d7ed', road:'#42678f', rim:'#bffcff', mist:[.77,.89,1] },
} as const;
export type Scene = keyof typeof scenes;
const sequence = Object.keys(scenes) as Scene[];
export const sceneLengthMM = 2_500_000;
export function sceneAt(mm: number, duel=false, opening: Scene='forest'): Scene {
  return duel ? 'forest' : sequence[(sequence.indexOf(opening)+Math.floor(Math.max(0,mm)/sceneLengthMM)) % sequence.length];
}

// Every other roadside encounter has enough runway for a pursuit. Keep the
// last 100 m clear so the dragon never follows the runner into another scene.
export function hydraTrail(mm: number) {
  const local = Math.max(0,mm) % sceneLengthMM;
  if (local>=2_400_000) return 0;
  const metres = local%480_000/1000;
  return Math.max(0,Math.min(1,(metres-48)/28,(214-metres)/24));
}

const history = new Map<string,string>();
function read(key: string) {
  try { return localStorage.getItem(key) ?? history.get(key); } catch { return history.get(key); }
}
function write(key: string, value: string) {
  history.set(key,value);
  try { localStorage.setItem(key,value); } catch { /* WebView storage may be disabled. */ }
}

// Draw once per solo entry, never on render, socket reconnect or app focus.
export function newSceneCycle(player: string) {
  const key='runner-scenes-'+player;
  const used = (read(key) ?? '').split(',').filter((s):s is Scene => sequence.includes(s as Scene));
  const last = read(key+'-last');
  const choices = sequence.filter(s => s!==last && s!==used.at(-1));
  const fresh = choices.filter(s => !used.includes(s));
  const pool = fresh.length ? fresh : choices;
  const opening = pool[Math.floor(Math.random()*pool.length)];
  write(key, fresh.length ? [...used,opening].join(',') : opening);
  const remember = (scene: Scene) => write(key+'-last',scene);
  remember(opening);
  return { opening, remember };
}
