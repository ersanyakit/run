import { PEPPERS, PepperVariety } from './peppers';

export const CROP_INK = '#282036';
export const CROP_STEM = '#4d863e';
export const CROP_LEAF_LIGHT = '#a6d64d';
export const CROP_LEAF_SHADE = '#285653';

const FRUIT_OUTLINES = {
  tapered: 'M-10 2 C-19 7 -17 22 -8 33 Q2 47 24 49 Q11 43 10 29 C9 15 11 7 5 3 Q0 0 -10 2Z',
  oval: 'M-10 3 C-23 9 -18 28 -10 40 C-3 51 11 51 16 38 C21 26 21 10 12 5 Q3 0 -10 3Z',
  blocky: 'M-9 5 C-19 -1 -25 8 -23 22 L-20 37 Q-18 50 -7 44 Q0 54 9 46 Q24 51 25 24 Q26 1 13 4 Q5 -2 -9 5Z',
  lantern: 'M-8 4 C-19 1 -25 12 -21 23 Q-19 34 -9 37 Q-4 46 7 43 Q17 42 19 30 C30 18 20 2 11 5 Q2 0 -8 4Z',
};

function paint(ctx: CanvasRenderingContext2D, path: Path2D, fill: string, width = 3) {
  ctx.fillStyle = fill;
  ctx.fill(path);
  ctx.strokeStyle = CROP_INK;
  ctx.lineWidth = width;
  ctx.stroke(path);
}

function drawPepper(ctx: CanvasRenderingContext2D, variety: PepperVariety, x: number, y: number, size: number, angle: number, ripe: boolean) {
  const pepper = PEPPERS[variety];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(size * (0.68 + pepper.width * 0.043), size * (0.73 + pepper.length * 0.019));
  const body = new Path2D(FRUIT_OUTLINES[pepper.shape]);
  ctx.fillStyle = ripe ? pepper.fruit : '#79b637';
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  ctx.fillStyle = 'rgba(54, 23, 65, 0.34)';
  ctx.fill(new Path2D('M13 -5 Q3 5 4 21 Q4 39 31 50 L34 -5Z'));
  ctx.fillStyle = ripe ? pepper.highlight : '#dcf378';
  ctx.fill(new Path2D('M-12 11 Q-7 5 -3 9 Q-10 19 -6 29 Q-16 26 -12 11Z'));
  ctx.restore();
  ctx.strokeStyle = CROP_INK;
  ctx.lineWidth = 3.5;
  ctx.stroke(body);
  paint(ctx, new Path2D('M-7 4 Q-4 0 -4 -4 Q-6 -9 1 -11 L6 -9 Q1 -6 4 1 Q10 1 13 6 L5 9 L-1 6 L-8 9Z'), CROP_STEM, 2.5);
  ctx.restore();
}

export const FRUIT_ATLAS_COLUMNS = 4;
export const FRUIT_ATLAS_VARIETIES = Object.values(PepperVariety);
export const FRUIT_ATLAS_ROWS = Math.ceil(2 * FRUIT_ATLAS_VARIETIES.length / FRUIT_ATLAS_COLUMNS);
export const FRUIT_ATLAS_ANCHOR_Y = 24 / 128;
const FRUIT_TILE_SIZE = 128;

export function drawFruitAtlas(): HTMLCanvasElement | undefined {
  const canvas = document.createElement('canvas');
  canvas.width = FRUIT_TILE_SIZE * FRUIT_ATLAS_COLUMNS;
  canvas.height = FRUIT_TILE_SIZE * FRUIT_ATLAS_ROWS;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.lineJoin = 'round';
  FRUIT_ATLAS_VARIETIES.forEach((variety, index) => {
    for (const ripe of [false, true]) {
      const tile = index + (ripe ? FRUIT_ATLAS_VARIETIES.length : 0);
      const x = (tile % FRUIT_ATLAS_COLUMNS + 0.5) * FRUIT_TILE_SIZE;
      const y = (Math.floor(tile / FRUIT_ATLAS_COLUMNS) + FRUIT_ATLAS_ANCHOR_Y) * FRUIT_TILE_SIZE;
      drawPepper(ctx, variety, x, y, 1.64, 0, ripe);
    }
  });
  return canvas;
}

export function drawFruitBadge(ctx: CanvasRenderingContext2D, variety: PepperVariety) {
  ctx.lineJoin = 'round';
  drawPepper(ctx, variety, 48, 26, 1.17, 0.32, true);
}

function drawLeaf(ctx: CanvasRenderingContext2D, x: number, y: number, length: number, width: number, angle: number, flip: number, fill: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(length / 100, width / 32 * flip);
  const edge = new Path2D('M0 0 C22 -50 60 -5 100 -23 C87 12 35 36 0 0Z');
  ctx.fillStyle = fill;
  ctx.fill(edge);
  ctx.fillStyle = CROP_LEAF_SHADE;
  ctx.fill(new Path2D('M0 0 C33 8 68 -1 100 -23 C87 12 35 36 0 0Z'));
  ctx.strokeStyle = CROP_INK;
  ctx.lineWidth = 3.6;
  ctx.stroke(edge);
  ctx.beginPath();
  ctx.moveTo(10, 0);
  ctx.quadraticCurveTo(52, 8, 78, -12);
  ctx.stroke();
  ctx.restore();
}

function drawSoil(ctx: CanvasRenderingContext2D) {
  paint(ctx, new Path2D('M45 195 L144 174 L244 195 L221 216 L129 226 L53 212Z'), '#89516a');
  paint(ctx, new Path2D('M45 195 Q82 179 136 176 Q185 169 244 195 Q188 208 129 212 Q89 210 45 195Z'), '#ca865b');
  ctx.fillStyle = '#a36455';
  ctx.fill(new Path2D('M71 195 Q137 182 198 190 Q164 192 126 202Z M106 204 Q159 195 221 195 Q172 205 129 209Z'));
  ctx.fillStyle = '#edb277';
  ctx.fill(new Path2D('M63 193 L89 188 L97 190 L70 196Z M166 185 L183 181 L198 185 L186 187Z'));
}

export function drawCropIllustration(ctx: CanvasRenderingContext2D, variety: PepperVariety, level: number) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  drawSoil(ctx);
  if (level <= 2) {
    paint(ctx, new Path2D('M125 190 Q123 181 134 180 Q142 179 144 186 Q137 194 125 190Z'), '#ffe389');
    if (level === 2) {
      ctx.lineWidth = 2;
      ctx.stroke(new Path2D('M136 184 Q147 178 149 171 Q154 170 155 174'));
    }
    return;
  }
  if (level === 12) {
    paint(ctx, new Path2D('M70 158 L200 147 L225 167 L103 182Z'), '#73435e');
    drawPepper(ctx, variety, 120, 128, 1.08, -0.57, true);
    drawPepper(ctx, variety, 173, 115, 1.14, 0.62, true);
    drawPepper(ctx, variety, 161, 142, 1, -0.46, true);
    paint(ctx, new Path2D('M70 158 L103 178 L225 166 L210 199 L105 211 L84 192Z'), '#c47c49');
    paint(ctx, new Path2D('M103 178 L225 166 L220 179 L101 192Z'), '#ffc36f');
    ctx.lineWidth = 2;
    ctx.stroke(new Path2D('M108 201 L203 190 M93 185 L86 176'));
    return;
  }

  const growth = level === 3 ? 0.36 : level === 4 ? 0.57 : level < 8 ? 0.82 : 1;
  const pepper = PEPPERS[variety];
  ctx.save();
  ctx.translate(144, 193);
  ctx.scale(growth, growth);
  ctx.translate(-144, -193);
  drawLeaf(ctx, 139, 124, 94, 31, -0.28, 1, pepper.foliage);
  if (level >= 5) drawLeaf(ctx, 148, 102, 87, 27, -2.53, -1, CROP_LEAF_LIGHT);

  const stem = new Path2D('M133 195 C147 173 115 154 128 127 C141 101 163 99 159 75 Q153 52 170 40 Q157 61 170 75 C186 108 147 116 143 139 C139 159 162 172 147 193Z');
  paint(ctx, stem, CROP_STEM, 4);
  ctx.strokeStyle = CROP_LEAF_LIGHT;
  ctx.lineWidth = 3;
  ctx.stroke(new Path2D('M142 184 C152 168 128 157 136 135 Q143 120 152 115 M165 92 Q167 81 164 75'));
  drawLeaf(ctx, 137, 155, 100, 33, -2.88, -1, pepper.foliage);
  if (level >= 4) drawLeaf(ctx, 142, 157, 102, 33, -0.04, 1, CROP_LEAF_LIGHT);
  if (level >= 5) {
    drawLeaf(ctx, 159, 116, 80, 28, -0.8, 1, CROP_LEAF_LIGHT);
    drawLeaf(ctx, 165, 79, 64, 23, -2.0, -1, pepper.foliage);
  }
  if (level === 6) paint(ctx, new Path2D('M174 57 Q162 52 169 42 Q177 35 180 43 Q183 52 174 57Z'), '#d9ed7b');
  if (level === 7) {
    paint(ctx, new Path2D('M173 47 C152 47 150 30 166 34 C166 18 185 19 185 34 C202 28 204 45 192 49 C202 62 186 70 179 59 C165 69 157 54 173 47Z'), '#ffe6a6');
    paint(ctx, new Path2D('M174 49 Q176 41 184 44 Q193 47 187 54 Q180 60 174 49Z'), '#efa04b', 2);
  }
  if (level >= 8) {
    const size = level === 8 ? 0.53 : level === 9 ? 0.78 : 1.04;
    const branches = new Path2D('M162 107 Q177 91 185 98');
    if (level >= 9) branches.addPath(new Path2D('M137 124 Q121 108 112 118'));
    if (level === 11) branches.addPath(new Path2D('M147 153 Q178 135 199 149'));
    ctx.strokeStyle = CROP_INK;
    ctx.lineWidth = 6;
    ctx.stroke(branches);
    ctx.strokeStyle = CROP_STEM;
    ctx.lineWidth = 3;
    ctx.stroke(branches);
    drawPepper(ctx, variety, 183, 101, size, -0.36, level >= 10);
    if (level >= 9) drawPepper(ctx, variety, 111, 121, size * 0.84, 0.38, level === 11);
    if (level === 11) drawPepper(ctx, variety, 200, 151, 0.74, -0.51, true);
  }
  ctx.restore();
}
