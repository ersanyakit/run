// Tile once in MapLibre, instead of adding a DOM element to every village cell.
export function villageMeadow() {
  const tile = document.createElement('canvas');
  const size = 256;
  tile.width = tile.height = size;
  const ctx = tile.getContext('2d')!;
  let seed = 107;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const base = ctx.createImageData(size, size);
  const wave = (t: number) => Math.sin(2 * Math.PI * t / size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const light = wave(x + y) * 8 + wave(2*x - y) * 6 + wave(5*y + x) * 4
        + wave(8*x + y*4) * 2 + (random() - 0.5) * 26;
      base.data[i] = 114 + light * 1.25;
      base.data[i+1] = 151 + light;
      base.data[i+2] = 70 + light * .4;
      base.data[i+3] = 255;
    }
  }
  ctx.putImageData(base, 0, 0);
  for (let i = 0; i < 250; i++) {
    const x = 4 + random() * 248, y = 5 + random() * 248;
    ctx.fillStyle = '#25442050';
    ctx.fillRect(x - 2, y, 5, 1.5);
    for (let j = -1; j <= 1; j++) {
      ctx.beginPath();
      ctx.moveTo(x + j - 1, y);
      ctx.lineTo(x + j * 3, y - 1 - 4 * random());
      ctx.lineTo(x + j + 1, y);
      ctx.fillStyle = random() < .5 ? '#d9e98185' : '#375e2c87';
      ctx.fill();
    }
    if (i % 14 === 0) {
      ctx.fillStyle = i % 28 === 0 ? '#ffe085' : '#fff6c9';
      ctx.fillRect(x, y - 4, 2, 2);
    }
  }
  return ctx.getImageData(0, 0, size, size);
}
