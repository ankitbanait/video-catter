'use strict';
// 0.15.1 (Windows): hidden drawing windows (export, Styles) must fit the screen there. enableLargerThanScreen only works on
// macOS, and Windows' display scaling (125-175%) changes how many pixels a window draws per CSS pixel. So a window is made
// small enough to fit the screen, drawn at a higher pixel density, and captured whole (no rectangle, so a different
// pixel density can't crop it), then sized to the frame. The result is the same frame at full size on every system.
const STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8];

// The density to draw a width x height frame at: 1 on a Mac (or when it already fits), otherwise the smallest step that fits.
function renderScale(width, height, override) {
  const t = +override; if (t >= 1 && t <= 8) return t;
  if (process.platform === 'darwin') return 1;
  try {
    const { screen } = require('electron'), wa = screen.getPrimaryDisplay().workAreaSize, room = { w: wa.width - 40, h: wa.height - 80 };
    for (const k of STEPS) if (width / k <= room.w && height / k <= room.h) return k;
  } catch {}
  return 4;
}

// Window size (in points), device-emulation settings and offscreen options for a frame drawn at density k.
function windowSize(width, height, k) { return { vw: Math.round(width / k), vh: Math.round(height / k) }; }
function offscreen(k) { return k === 1 ? true : { deviceScaleFactor: k }; }

// 0.15.4 (Windows): the part of a capture that is the drawn frame. On Windows a capture can come back a few pixels larger
// than the page's view, which showed as a light strip along the right and bottom of exported videos. The page reports its
// view (or the element given by selector) and pixel density once; captures of that size are then cut to that area.
// Returns null when the frame already fills the capture (always on a Mac) or the sizes make no sense, so nothing changes.
async function frameArea(webContents, selector) {
  const m = await webContents.executeJavaScript(`(()=>{const e=${selector ? 'document.querySelector(' + JSON.stringify(selector) + ')' : 'null'};const r=e&&e.getClientRects().length?e.getBoundingClientRect():{left:0,top:0,width:innerWidth,height:innerHeight};return {w:innerWidth,h:innerHeight,dpr:devicePixelRatio,x:r.left,y:r.top,rw:r.width,rh:r.height}})()`).catch(() => null);
  const img = await webContents.capturePage().catch(() => null);
  if (!m || !img || !(m.w > 0) || !(m.h > 0)) return null;
  const s = img.getSize(), fits = d => {
    const x = Math.max(0, Math.round(m.x * d)), y = Math.max(0, Math.round(m.y * d));
    const width = Math.min(s.width - x, Math.round(m.rw * d)), height = Math.min(s.height - y, Math.round(m.rh * d));
    // a strip of a few pixels is cut; a much smaller area means the capture uses another density, so try the next guess
    return width >= s.width * 0.97 && height >= s.height * 0.97 ? { x, y, width, height } : null;
  };
  const area = fits(m.dpr > 0 ? m.dpr : 1) || fits(Math.min(s.width / m.w, s.height / m.h));
  if (!area || (area.x === 0 && area.y === 0 && area.width === s.width && area.height === s.height)) return null;
  return { ...area, from: { width: s.width, height: s.height } };
}

// The whole window (or its frame area, see frameArea) as a frame of exactly width x height.
async function capture(webContents, width, height, area) {
  let img = await webContents.capturePage();
  if (area) { const s = img.getSize(); if (s.width === area.from.width && s.height === area.from.height) img = img.crop({ x: area.x, y: area.y, width: area.width, height: area.height }); }
  const s = img.getSize(); if (s.width !== width || s.height !== height) img = img.resize({ width, height, quality: 'best' });
  return img;
}

// What the window really is, for diagnostics.log: size in points, pixel density, and the size a capture comes back at.
async function probe(webContents) {
  const page = await webContents.executeJavaScript('({w:innerWidth,h:innerHeight,dpr:devicePixelRatio})').catch(() => null);
  const img = await webContents.capturePage().catch(() => null);
  return { page, capture: img ? img.getSize() : null };
}

module.exports = { renderScale, windowSize, offscreen, capture, probe, frameArea };
