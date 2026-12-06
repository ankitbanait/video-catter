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

// The whole window as a frame of exactly width x height.
async function capture(webContents, width, height) {
  let img = await webContents.capturePage();
  const s = img.getSize(); if (s.width !== width || s.height !== height) img = img.resize({ width, height, quality: 'best' });
  return img;
}

// What the window really is, for diagnostics.log: size in points, pixel density, and the size a capture comes back at.
async function probe(webContents) {
  const page = await webContents.executeJavaScript('({w:innerWidth,h:innerHeight,dpr:devicePixelRatio})').catch(() => null);
  const img = await webContents.capturePage().catch(() => null);
  return { page, capture: img ? img.getSize() : null };
}

module.exports = { renderScale, windowSize, offscreen, capture, probe };
