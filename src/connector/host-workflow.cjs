'use strict';
/* 0.20: recipes, kept in recipes.json in the app's data folder. The page builds and applies them (wish-workflow-v20.js);
   this file only stores them. */
const fs = require('fs'), path = require('path');
module.exports = ({ app, log }) => {
  const file = () => path.join(app.getPath('userData'), 'recipes.json');
  const load = () => { try { const d = JSON.parse(fs.readFileSync(file(), 'utf8')); return Array.isArray(d.recipes) ? d : { recipes: [] }; } catch { return { recipes: [] }; } };
  const save = d => { const f = file(), tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(d, null, 1), { mode: 0o600 }); fs.renameSync(tmp, f); };
  const clean = v => JSON.parse(JSON.stringify(v ?? null));
  return {
    handlers: {},
    ipc: {
      list: async () => load().recipes,
      get: async name => load().recipes.find(r => r.name.toLowerCase() === String(name || '').toLowerCase()) || null,
      put: async recipe => {
        const r = clean(recipe); if (!r || typeof r.name !== 'string' || !r.name.trim()) throw Error('A recipe needs a name.');
        if (JSON.stringify(r).length > 200000) throw Error('That recipe is too large.');
        r.name = r.name.trim().slice(0, 60); const d = load();
        d.recipes = [r, ...d.recipes.filter(x => x.name.toLowerCase() !== r.name.toLowerCase())].slice(0, 100); save(d); log('recipe saved: ' + r.name); return true;
      },
      remove: async name => { const d = load(), n = d.recipes.length; d.recipes = d.recipes.filter(x => x.name.toLowerCase() !== String(name || '').toLowerCase()); save(d); return d.recipes.length < n; }
    }
  };
};
