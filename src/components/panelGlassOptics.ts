/** Optical displacement field for a rounded pane of glass. Red/green encode X/Y
 * normal vectors pointing into the pane; the flat center is neutral. */
export function buildGlassDisplacement(width: number, height: number, cornerRadius: number, rimWidth = 20) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const radius = Math.max(0, Math.min(cornerRadius, w / 2, h / 2));
  const rim = Math.max(1, Math.min(rimWidth, h / 2, w / 2));
  const halfW = w / 2 - radius;
  const halfH = h / 2 - radius;
  const pixels = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - w / 2;
      const dy = y + 0.5 - h / 2;
      const ax = Math.abs(dx) - halfW;
      const ay = Math.abs(dy) - halfH;
      const cx = Math.max(0, ax);
      const cy = Math.max(0, ay);
      const cornerDistance = Math.hypot(cx, cy);
      const inset = radius - (cornerDistance + Math.min(0, Math.max(ax, ay)));
      let nx = 0, ny = 0;
      if (inset >= 0 && inset < rim) {
        // Analytic outward surface normal: rounded corners have a radial normal;
        // straight edges have an axis-aligned normal. Fade it smoothly to zero.
        if (cornerDistance > 0) {
          nx = Math.sign(dx) * cx / cornerDistance;
          ny = Math.sign(dy) * cy / cornerDistance;
        } else if (ax >= ay) {
          nx = Math.sign(dx);
        } else {
          ny = Math.sign(dy);
        }
        const bend = Math.cos(inset / rim * Math.PI / 2) ** 2;
        nx *= bend;
        ny *= bend;
      }
      const i = (y * w + x) * 4;
      pixels[i] = Math.round(128 - nx * 126);
      pixels[i + 1] = Math.round(128 - ny * 126);
      pixels[i + 2] = 128;
      pixels[i + 3] = 255;
    }
  }
  return pixels;
}

/** URL-valued live backdrop filters are currently reliable in Blink, not WebKit/Gecko. */
export function supportsLiveGlass(userAgent: string, supportsUrlBackdrop: boolean) {
  return supportsUrlBackdrop && /\b(?:HeadlessChrome|Chrome|Chromium|Edg|OPR)\//.test(userAgent) &&
    !/\b(?:CriOS|FxiOS|EdgiOS)\/|iPhone|iPad/i.test(userAgent);
}
