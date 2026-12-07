// Checks for the frame area cut out of export captures (src/engines/render-scale.cjs, 0.15.4).
// Usage: node tools/render_scale_test.cjs   (exit code 0 when all pass; needs no Electron)
const assert = require('node:assert'), { frameArea, capture } = require('../src/engines/render-scale.cjs');
const page = (m, size) => ({ executeJavaScript: async () => m, capturePage: async () => image(size) });
const image = size => ({ size, getSize() { return this.size; }, crop(r) { return image({ width: r.width, height: r.height, cropped: r }); }, resize(s) { return image({ width: s.width, height: s.height, from: this.size }); } });
(async () => {
  const view = { w: 432, h: 768, dpr: 2.5, x: 0, y: 0, rw: 432, rh: 768 };
  // Mac: the capture is exactly the view, so nothing is cut
  assert.strictEqual(await frameArea(page(view, { width: 1080, height: 1920 })), null);
  // Windows: the capture is a few pixels larger than the view (the light strip on the right and bottom)
  const a = await frameArea(page(view, { width: 1086, height: 1926 }));
  assert.deepStrictEqual(a, { x: 0, y: 0, width: 1080, height: 1920, from: { width: 1086, height: 1926 } });
  // the capture uses another density than the page reports: the whole capture is the view, nothing is cut
  assert.strictEqual(await frameArea(page(view, { width: 1350, height: 2400 })), null);
  // another density and a strip: cut proportionally
  const b = await frameArea(page({ ...view, dpr: 2 }, { width: 1086, height: 1926 }));
  assert.ok(b && b.width >= 1080 && b.width < 1086 && b.height <= 1926, JSON.stringify(b));
  // nonsense from the page: nothing is cut
  assert.strictEqual(await frameArea(page(null, { width: 1080, height: 1920 })), null);
  assert.strictEqual(await frameArea(page({ ...view, rw: 100, rh: 100 }, { width: 1086, height: 1926 })), null);
  // capture cuts only captures of the measured size, then sizes the frame
  const wc = { capturePage: async () => image({ width: 1086, height: 1926 }) };
  const img = await capture(wc, 1080, 1920, a);
  assert.deepStrictEqual(img.size.cropped, { x: 0, y: 0, width: 1080, height: 1920 });
  const other = await capture({ capturePage: async () => image({ width: 1000, height: 1800 }) }, 1080, 1920, a);
  assert.ok(!other.size.cropped && other.size.width === 1080);
  console.log('render-scale: all passed');
})().catch(e => { console.error(e); process.exit(1); });
