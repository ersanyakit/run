// Vector tiles can simplify away the shared vertex of two ground-level
// streets. Split crossings before building the walking graph.
export function connectJunctions(lines: number[][][]) {
  type Segment = { a: number[]; dx: number; dy: number; cuts: Map<number, number[]> };
  const cells = new Map<string, Segment[]>();
  const segments: Segment[] = [];
  const cell = (n: number) => Math.floor(n * 2000);
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      if (!dx && !dy) continue;
      const cuts = new Map([[0, a], [1, b]]);
      const segment = { a, dx, dy, cuts };
      const nearby = new Set<Segment>();
      for (let x = cell(Math.min(a[0], b[0])); x <= cell(Math.max(a[0], b[0])); x++) {
        for (let y = cell(Math.min(a[1], b[1])); y <= cell(Math.max(a[1], b[1])); y++) {
          const key = x + '/' + y;
          const bucket = cells.get(key) ?? [];
          bucket.forEach(other => nearby.add(other));
          bucket.push(segment);
          cells.set(key, bucket);
        }
      }
      for (const other of nearby) {
        const det = dx * other.dy - dy * other.dx;
        if (Math.abs(det) < 1e-16) continue;
        const x = other.a[0] - a[0], y = other.a[1] - a[1];
        const t = (x * other.dy - y * other.dx) / det;
        const u = (x * dy - y * dx) / det;
        if (t < -1e-8 || t > 1.00000001 || u < -1e-8 || u > 1.00000001) continue;
        const point = [a[0] + t * dx, a[1] + t * dy];
        if (t > 1e-8 && t < .99999999) cuts.set(t, point);
        if (u > 1e-8 && u < .99999999) other.cuts.set(u, point);
      }
      segments.push(segment);
    }
  }
  return segments.map(({ cuts }) => [...cuts].sort(([a], [b]) => a - b).map(([, point]) => point));
}
