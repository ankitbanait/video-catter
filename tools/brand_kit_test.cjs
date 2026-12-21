'use strict';
// 0.20: the Brand Kit (src/engines/brand-kit.cjs) and where it reaches: the Director's brief, style films, the connector.
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createBrandKit } = require('../src/engines/brand-kit.cjs'), { createDirector } = require('../src/knowledge/director.cjs');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vc-bk-'));
  let sharp = null; try { sharp = require('sharp'); } catch { }
  const k = createBrandKit({ dir, sharp });
  ok(!k.get().set && k.text() === '' && k.forScene() === null, 'no kit: nothing reaches a prompt or a film');
  k.set({ name: 'Chai Co', colours: [{ hex: '#2b4bd3', role: 'primary' }, { hex: 'red' }, { hex: '#F72F8E', role: 'nope' }], fonts: { heading: 'Anton', body: 'DM Sans; drop table' }, voice: 'Warm and plain.', facts: 'Founded in 2019\nShips across India\n', avoid: ['cheap'], website: 'http://x.com', by_default: true });
  const g = k.get();
  ok(g.set && g.name === 'Chai Co' && g.colours.length === 2 && g.colours[0].hex === '#2B4BD3' && g.colours[1].role === 'accent', 'colours kept only as hex, with roles');
  ok(g.fonts.heading === 'Anton' && g.fonts.body === '' && g.facts.length === 2 && g.website === '' && g.by_default, 'fonts, facts and website checked');
  k.set({ tagline: 'Good tea' }); ok(k.get().name === 'Chai Co' && k.get().tagline === 'Good tea', 'only the fields given change');
  ok((fs.statSync(path.join(dir, 'brand-kit.json')).mode & 0o777) === 0o600, 'kept private on this computer');
  const t = k.text(); ok(/^<brand_kit>/.test(t) && /Approved facts/.test(t) && /Ships across India/.test(t) && /Never say or show: cheap/.test(t), 'the kit as a tagged block with approved facts and what to avoid');
  const d = createDirector({ brand: k }); ok(d.brief({ step: 'scene' }).includes('<brand_kit>') && d.brief({ step: 'plan' }).includes('Chai Co'), 'every brief carries the kit');
  if (sharp) { const src = path.join(dir, 'l.png'); await sharp({ create: { width: 2000, height: 800, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 0.5 } } }).png().toFile(src); await k.setLogo(src);
    const m = await sharp(k.get().logo).metadata(); ok(m.width === 1024 && m.hasAlpha && /^file:/.test(k.forScene().logo), 'the logo is kept as a PNG of at most 1024 px with transparency, and reaches a film as a file address'); }
  // where it is used
  const R = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
  ok(/brand: \(job\.answers\?\.brand \|\| job\.answers\?\.brand_look\) && job\.brandKit/.test(R('styles/render.cjs')) && /filmData\.brand\?\.logo \? \[filmData\.brand\.logo\]/.test(R('styles/render.cjs')), 'a film that uses the brand gets it, and its locked page may read only that logo');
  ok(/brand: a\.brand === true/.test(R('styles/jobs.cjs')) && /id="j-brandsel"/.test(R('styles-j.js')), 'the style form chooses my brand or a brand look');
  const L = require('../src/reels/library.cjs').createReelsLibrary(), film = { title: 'T', language: 'en', width: 1080, height: 1920, duration: 8, fps: 30, captions: false, beats: [], brand: { name: 'Chai Co', colours: [], fonts: {}, logo: 'file:///x.png' } };
  const sp = await L.scenePrompt('reel-009', film); ok(/Use the brand: its colours replace/.test(sp) && /D\.brand/.test(sp), 'the scene is told how to wear the brand');
  ok(!/Use the brand: its colours/.test(await L.scenePrompt('reel-009', { ...film, brand: null })), 'and nothing about it when the brand is off');
  // brand looks and reading a website
  const looks = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'brandlooks', 'catalog.json'), 'utf8')).looks;
  ok(looks.length === 152 && looks.every(l => fs.existsSync(path.join(__dirname, '..', 'src', 'brandlooks', 'design', l.id + '.md'))) && looks.some(l => l.id === 'stripe'), '152 brand looks, each with its design system');
  const sp2 = await L.scenePrompt('reel-009', { ...film, brand: { name: 'Stripe', colours: [{ hex: '#635BFF', role: 'primary' }], fonts: {}, logo: null, look: 'stripe', design: '# Stripe design system' } }); ok(/<design_system name="stripe">/.test(sp2) && /Follow the design system/.test(sp2), 'a brand look brings its design system into the scene');
  ok(/never show the brand's name, wordmark or logo/.test(sp2) && !/"name":"Stripe"/.test(sp2), 'a brand look never puts the brand name in the film');
  const X = require('../src/engines/brand-extract.cjs');
  ok(['127.0.0.1', '10.1.2.3', '192.168.0.1', '172.20.1.1', '169.254.1.1', '::1', 'fd00::1'].every(X.PRIVATE) && !X.PRIVATE('8.8.8.8'), 'this computer and the local network are never read');
  assert.throws(() => X.checkUrl('http://example.com')); assert.throws(() => X.checkUrl('ftp://x')); assert.throws(() => X.checkUrl('https://u:p@example.com')); ok(X.checkUrl('example.com').href === 'https://example.com/', 'https only, a bare name becomes https');
  ok(!(await X.publicHost('localhost')) && !(await X.publicHost('10.0.0.1')), 'local hosts are refused');
  const r = X.roles({ bg: { '#FFFFFF': 900, '#F5F5F5': 100 }, fg: { '#111111': 500 }, act: { '#635BFF': 800, '#FFFFFF': 200, '#00D4FF': 300 }, theme: '' });
  ok(r.find(x => x.role === 'background').hex === '#FFFFFF' && r.find(x => x.role === 'text').hex === '#111111' && r.find(x => x.role === 'primary').hex === '#635BFF' && r.find(x => x.role === 'accent').hex === '#00D4FF', 'colour roles from how much of the page each colour covers');
  // compare
  ok(/event\('compareExportV20'/.test(R('main.cjs')) && /hstack/.test(R('main.cjs')) && /function compareRef/.test(R('styles-j.js')), 'the film and its reference side by side, and as one video');
  const T = require('../src/connector/tools.cjs').tools; ok(T.some(x => x.name === 'get_brand_kit') && T.some(x => x.name === 'set_brand_kit' && x.permission === 'edit'), 'assistants can read and set the kit');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('brand kit: ' + n + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
