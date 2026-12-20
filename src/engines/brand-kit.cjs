'use strict';
// 0.20: the person's Brand Kit (idea from nexu-io/openmotion, Apache-2.0: the Brand Kit section of Motion.md). Their name,
// colours, fonts, logo, voice and approved facts, kept on this computer and given to every AI route, so films say only
// what the brand may say and look like the brand when the person asks for it. Stored in brand-kit.json (0600) with the
// logo as brand/logo.png beside it.
const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path'), { pathToFileURL } = require('node:url');

const HEX = /^#[0-9a-f]{6}$/i, FONT = /^[A-Za-z0-9][A-Za-z0-9 ]{1,39}$/, ROLES = ['primary', 'accent', 'background', 'text', 'extra'];
const clip = (v, n) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '';
const list = (v, n, each) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split('\n') : []).map(x => clip(x, each)).filter(Boolean).slice(0, n);

function createBrandKit({ dir, sharp = null }) {
  const file = path.join(dir, 'brand-kit.json'), logoFile = path.join(dir, 'brand', 'logo.png');
  let data = null;
  function load() {
    if (data) return data;
    try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); data = d && typeof d === 'object' ? d : {}; } catch { data = {}; }
    return data;
  }
  function save() { fs.mkdirSync(dir, { recursive: true }); const t = file + '.tmp'; fs.writeFileSync(t, JSON.stringify(data, null, 1), { mode: 0o600 }); fs.renameSync(t, file); }
  function clean(a = {}) {
    const colours = (Array.isArray(a.colours) ? a.colours : []).map(c => typeof c === 'string' ? { hex: c } : c).filter(c => c && HEX.test(String(c.hex || ''))).slice(0, 6).map((c, i) => ({ hex: String(c.hex).toUpperCase(), role: ROLES.includes(c.role) ? c.role : ROLES[Math.min(i, 4)] }));
    const font = v => FONT.test(String(v || '').trim()) ? String(v).trim() : '';
    return {
      name: clip(a.name, 60), tagline: clip(a.tagline, 120), colours, fonts: { heading: font(a.fonts?.heading ?? a.heading_font), body: font(a.fonts?.body ?? a.body_font) },
      voice: clip(a.voice, 300), facts: list(a.facts, 20, 200), avoid: list(a.avoid, 20, 120), website: /^https:\/\/[^\s]{3,200}$/.test(a.website || '') ? a.website : '',
      by_default: a.by_default === true
    };
  }
  const has = d => !!(d.name || d.colours?.length || d.fonts?.heading || d.facts?.length || d.logo);
  return {
    get() { const d = load(); return { ...JSON.parse(JSON.stringify(d)), logo: d.logo && fs.existsSync(logoFile) ? logoFile : null, set: has(d) }; },
    set(a = {}) { const d = load(), next = clean({ ...d, ...a, fonts: { ...(d.fonts || {}), ...(a.fonts || {}) } }); data = { ...next, logo: d.logo || null, updated: Date.now() }; save(); return this.get(); },
    // a picture file becomes the logo: kept as a PNG of at most 1024 px, transparency kept
    async setLogo(src) {
      if (!sharp) throw Error('Pictures cannot be read here.');
      if (typeof src !== 'string' || !path.isAbsolute(src) || !fs.existsSync(src)) throw Error('Choose the logo picture.');
      await fsp.mkdir(path.dirname(logoFile), { recursive: true });
      await sharp(src).rotate().resize({ width: 1024, height: 1024, fit: 'inside', withoutEnlargement: true }).png().toFile(logoFile + '.tmp');
      await fsp.rename(logoFile + '.tmp', logoFile); const d = load(); d.logo = 'brand/logo.png'; d.updated = Date.now(); save(); return this.get();
    },
    async removeLogo() { await fsp.rm(logoFile, { force: true }); const d = load(); d.logo = null; save(); return this.get(); },
    clear() { data = {}; save(); try { fs.rmSync(logoFile, { force: true }); } catch { } return this.get(); },
    // for prompts: the kit as a tagged block, or '' when there is none
    text() {
      const d = load(); if (!has(d)) return '';
      const L = ['<brand_kit>', 'The person\'s brand. Use it when they ask for their brand, or when a film is made with their brand switched on; their request in this conversation wins over it.'];
      if (d.name) L.push('Name: ' + d.name + (d.tagline ? ' (tagline: ' + d.tagline + ')' : ''));
      if (d.colours?.length) L.push('Colours: ' + d.colours.map(c => c.hex + ' ' + c.role).join(', '));
      if (d.fonts?.heading || d.fonts?.body) L.push('Fonts: ' + [d.fonts.heading && 'headings "' + d.fonts.heading + '"', d.fonts.body && 'text "' + d.fonts.body + '"'].filter(Boolean).join(', '));
      if (d.voice) L.push('Voice and tone: ' + d.voice);
      if (d.facts?.length) L.push('Approved facts (state only these about the brand; anything else is checked with the person first):', ...d.facts.map(f => '- ' + f));
      if (d.avoid?.length) L.push('Never say or show: ' + d.avoid.join('; '));
      if (d.logo && fs.existsSync(logoFile)) L.push('Logo: available to the film as D.brand.logo.');
      if (d.website) L.push('Website: ' + d.website);
      L.push('</brand_kit>');
      return L.join('\n');
    },
    // what a scene receives as VideoScene.data.brand, and the logo file its locked page may read
    forScene() { const d = load(); if (!has(d)) return null; const logo = d.logo && fs.existsSync(logoFile) ? pathToFileURL(logoFile).href : null; return { name: d.name || '', tagline: d.tagline || '', colours: d.colours || [], fonts: d.fonts || {}, logo, key: String(d.updated || 0) }; }
  };
}
module.exports = { createBrandKit };
