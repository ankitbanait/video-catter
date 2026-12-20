'use strict';
// 0.20: a Brand Kit from a public website (idea from nexu-io/openmotion, Apache-2.0, which adapts HyperFrames' style
// extractor). The page opens in a hidden window with its own in-memory session (no cookies, no logins, no Node, no
// downloads, no pop-ups, no permissions), over https only and never to this computer or the local network. The page's
// computed styles give the colours by how much of the page they cover, the fonts of headings and text, the name and a
// logo; nothing is kept from the visit except what the person then saves.
const dns = require('node:dns').promises, net = require('node:net'), crypto = require('node:crypto');

const PRIVATE = ip => {
  if (net.isIPv4(ip)) { const [a, b] = ip.split('.').map(Number); return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224; }
  const x = ip.toLowerCase(); return x === '::1' || x === '::' || x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80') || x.startsWith('::ffff:') && PRIVATE(x.slice(7));
};
async function publicHost(host) {
  if (!host || host === 'localhost' || /\.(local|internal|lan|home)$/i.test(host)) return false;
  if (net.isIP(host)) return !PRIVATE(host);
  try { const all = await dns.lookup(host, { all: true }); return all.length > 0 && all.every(a => !PRIVATE(a.address)); } catch { return false; }
}
function checkUrl(u) {
  const t = String(u || '').trim(); if ((/^[a-z][a-z0-9+.-]*:\/\//i.test(t) || /^(javascript|data|file|blob|mailto|about|vbscript):/i.test(t)) && !/^https?:\/\//i.test(t)) throw Error('Use the site\'s https address.');
  let url; try { url = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); } catch { throw Error('That is not a website address.'); }
  if (url.protocol !== 'https:') throw Error('Use the site\'s https address.');
  if (url.username || url.password) throw Error('Use the plain website address.');
  return url;
}

// Runs inside the page. Returns colours with the share of the page they cover, fonts, name, description and logo candidates.
const EXTRACT = `(() => {
  const vis = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.1 && r.top < innerHeight * 3; };
  const rgb = c => { const m = /rgba?\\(([\\d.]+),\\s*([\\d.]+),\\s*([\\d.]+)(?:,\\s*([\\d.]+))?/.exec(c || ''); return m && (m[4] === undefined || +m[4] > 0.5) ? [+m[1], +m[2], +m[3]].map(Math.round) : null; };
  const hex = a => '#' + a.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  const bg = {}, fg = {}, act = {}; let n = 0;
  const add = (o, c, w) => { if (c) o[hex(c)] = (o[hex(c)] || 0) + w; };
  add(bg, rgb(getComputedStyle(document.body).backgroundColor) || rgb(getComputedStyle(document.documentElement).backgroundColor) || [255, 255, 255], innerWidth * innerHeight);
  for (const e of document.querySelectorAll('body *')) {
    if (++n > 5000) break; if (!vis(e)) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect(), area = Math.min(r.width * r.height, innerWidth * innerHeight * 2);
    add(bg, rgb(s.backgroundColor), area);
    const own = [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim());
    if (own) add(fg, rgb(s.color), (e.textContent || '').trim().length * parseFloat(s.fontSize));
    if (/^(A|BUTTON)$/.test(e.tagName) || e.getAttribute('role') === 'button' || /btn|button|cta/i.test(e.className && e.className.baseVal === undefined ? e.className : '')) { add(act, rgb(s.backgroundColor), area + 2000); add(act, rgb(s.color), 600); }
  }
  const font = sel => { const e = document.querySelector(sel); return e ? getComputedStyle(e).fontFamily : ''; };
  const meta = n => document.querySelector('meta[property="' + n + '"],meta[name="' + n + '"]')?.content || '';
  const logos = [];
  for (const e of document.querySelectorAll('header img, header svg, nav img, nav svg, a[href="/"] img, a[href="/"] svg, [class*="logo" i] img, [class*="logo" i] svg, img[alt*="logo" i], svg[aria-label*="logo" i]')) {
    if (!vis(e)) continue; const r = e.getBoundingClientRect(); if (r.top > 400) continue;
    if (e.tagName.toLowerCase() === 'svg') { const c = e.cloneNode(true); if (!c.getAttribute('xmlns')) c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); if (!c.getAttribute('viewBox')) c.setAttribute('viewBox', '0 0 ' + Math.round(r.width) + ' ' + Math.round(r.height)); c.setAttribute('width', Math.round(r.width * 4)); c.setAttribute('height', Math.round(r.height * 4)); logos.push({ kind: 'svg', svg: c.outerHTML.slice(0, 400000), w: r.width, h: r.height }); }
    else if (e.currentSrc || e.src) logos.push({ kind: 'img', src: e.currentSrc || e.src, w: r.width, h: r.height });
    if (logos.length >= 4) break;
  }
  for (const l of document.querySelectorAll('link[rel~="apple-touch-icon"], link[rel~="icon"]')) if (l.href) logos.push({ kind: 'icon', src: l.href, w: 0, h: 0 });
  return { title: document.title || '', site: meta('og:site_name') || meta('application-name') || '', description: meta('description') || meta('og:description') || '', theme: meta('theme-color') || '',
    bg, fg, act, fonts: { heading: font('h1') || font('h2') || font('header'), body: font('p') || getComputedStyle(document.body).fontFamily }, logos };
})()`;

const lum = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const sat = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx === 0 ? 0 : (mx - mn) / mx; };
const top = o => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).map(([h]) => h);
const far = (a, b) => { const d = [1, 3, 5].reduce((n, i) => n + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0); return d > 60; };
// Picks the four roles: the background is what covers most of the page, the text the most used text colour, the
// primary the most used strong colour on buttons and links, the accent a second strong colour that differs from it.
function roles(r) {
  const background = top(r.bg)[0] || '#FFFFFF', text = top(r.fg).find(h => far(h, background)) || (lum(background) > 0.5 ? '#111111' : '#FFFFFF');
  const strong = [...top(r.act), ...top(r.bg), ...top(r.fg)].filter(h => sat(h) > 0.35 && far(h, background));
  const theme = /^#[0-9a-f]{6}$/i.test(r.theme || '') ? r.theme.toUpperCase() : null;
  const primary = (theme && sat(theme) > 0.35 ? theme : strong[0]) || text, accent = strong.find(h => far(h, primary) && far(h, background)) || '';
  return [{ hex: primary, role: 'primary' }, ...(accent ? [{ hex: accent, role: 'accent' }] : []), { hex: background, role: 'background' }, { hex: text, role: 'text' }];
}
function fontOf(stack, known) {
  const fams = String(stack || '').split(',').map(x => x.replace(/["']/g, '').trim()).filter(Boolean);
  for (const f of fams) { const k = known.find(x => x.toLowerCase() === f.toLowerCase()); if (k) return { font: k, site: fams[0] }; }
  const t = fams.join(' ').toLowerCase();
  return { font: /mono/.test(t) ? 'Space Mono' : /serif/.test(t) && !/sans/.test(t) ? 'Fraunces' : /condensed|narrow/.test(t) ? 'Oswald' : /rounded/.test(t) ? 'Nunito' : 'Inter', site: fams[0] || '' };
}

function createBrandExtractor({ BrowserWindow, fetch: get = globalThis.fetch, knownFonts = [], log = () => { } }) {
  let busy = false;
  async function extract(address, { timeoutMs = 30000 } = {}) {
    const url = checkUrl(address);
    if (!(await publicHost(url.hostname))) throw Error('That address is not a public website.');
    if (busy) throw Error('A website is already being read.');
    busy = true; let win = null;
    try {
      win = new BrowserWindow({ show: false, width: 1440, height: 900, webPreferences: { partition: 'vc-brand-' + crypto.randomBytes(6).toString('hex'), nodeIntegration: false, contextIsolation: true, sandbox: true, javascript: true, offscreen: true, backgroundThrottling: false } });
      const ses = win.webContents.session;
      ses.webRequest.onBeforeRequest(async (d, cb) => { try { const u = new URL(d.url); if (/^(data|blob):/.test(u.protocol)) return cb({}); if (u.protocol !== 'https:') return cb({ cancel: true }); if (net.isIP(u.hostname) && PRIVATE(u.hostname)) return cb({ cancel: true }); if (u.hostname === 'localhost') return cb({ cancel: true }); cb({}); } catch { cb({ cancel: true }); } });
      ses.setPermissionRequestHandler((wc, p, cb) => cb(false)); ses.setPermissionCheckHandler(() => false);
      ses.on('will-download', e => e.preventDefault());
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.setAudioMuted(true);
      await Promise.race([win.loadURL(url.href, { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36' }), new Promise((_, rej) => setTimeout(() => rej(Error('The website took too long to open.')), timeoutMs))]);
      await new Promise(r => setTimeout(r, 2500));
      const finalUrl = new URL(win.webContents.getURL()); if (finalUrl.protocol !== 'https:' || !(await publicHost(finalUrl.hostname))) throw Error('The website sent the app somewhere it may not go.');
      const raw = await win.webContents.executeJavaScript(EXTRACT, true);
      const name = String(raw.site || raw.title.split(/\s[|\u2013\u2014:-]\s/)[0] || finalUrl.hostname.replace(/^www\./, '')).trim().slice(0, 60);
      const h = fontOf(raw.fonts?.heading, knownFonts), b = fontOf(raw.fonts?.body, knownFonts);
      return { name, tagline: String(raw.description || '').replace(/\s+/g, ' ').trim().slice(0, 120), colours: roles(raw), fonts: { heading: h.font, body: b.font }, siteFonts: { heading: h.site, body: b.site }, website: finalUrl.origin, logos: (raw.logos || []).slice(0, 6) };
    } finally { busy = false; try { win?.destroy(); } catch { } }
  }
  // The logo the page shows, as a file: an inline SVG is written as it is; a picture is fetched over https (public
  // hosts only, at most 5 MB, an image type), then the Brand Kit turns it into a PNG.
  async function logoFile(logos, dir) {
    const fsp = require('node:fs/promises'), path = require('node:path'); await fsp.mkdir(dir, { recursive: true });
    for (const l of logos || []) {
      try {
        if (l.kind === 'svg' && /^<svg[\s>]/.test(l.svg || '') && !/<script|on\w+=|href\s*=\s*["']?(?:https?:|javascript:)/i.test(l.svg)) { const f = path.join(dir, 'site-logo-' + crypto.randomBytes(4).toString('hex') + '.svg'); await fsp.writeFile(f, l.svg); return f; }
        if (!l.src) continue; const u = new URL(l.src); if (u.protocol !== 'https:' || !(await publicHost(u.hostname))) continue;
        const r = await get(u.href, { redirect: 'error' }); const type = String(r.headers.get('content-type') || ''); if (!r.ok || !/^image\//.test(type)) continue;
        const buf = Buffer.from(await r.arrayBuffer()); if (!buf.length || buf.length > 5 * 1024 * 1024) continue;
        const f = path.join(dir, 'site-logo-' + crypto.randomBytes(4).toString('hex') + (/svg/.test(type) ? '.svg' : '.img')); await fsp.writeFile(f, buf); return f;
      } catch (e) { log('brand logo: ' + e.message); }
    }
    return null;
  }
  return { extract, logoFile };
}
module.exports = { createBrandExtractor, roles, checkUrl, publicHost, PRIVATE };
