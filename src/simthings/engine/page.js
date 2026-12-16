'use strict';
// The page the film is drawn on in the hidden render window (src/simthings/render.cjs).
window.SimFilm = (() => {
  let eng = null;
  const FACES = ['200', '300', '400', '500', '600', '700'].map(w => w + ' 40px Poppins').concat(['italic 800 40px "Playfair Display"', 'italic 900 40px "Playfair Display"', '900 40px "Playfair Display"', '40px "Pinyon Script"', '40px Anton', 'italic 40px "Instrument Serif"', '40px "Instrument Serif"']);
  return {
    async load(film) { eng = SimEngine.create(film); const foot = document.createElement('img'); foot.decoding = 'sync'; /* shown in the same paint as everything else of its frame */ eng.mount(document.getElementById('rStage'), foot); await Promise.all(FACES.map(f => document.fonts.load(f, 'Aa₹').catch(() => { }))); await document.fonts.ready; return { blocks: film.blocks.length }; },
    async seek(t, tc, url) { const r = await eng.seek(t, tc, url || ''); return r.look; },
    // two paints, so a capture is never the moment before
    settle: () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1)))),
    boxes: () => eng.boxes()
  };
})();
