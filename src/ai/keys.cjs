'use strict';
// API keys for "Draft with AI". A key is the person's own secret for a paid service, so:
// - it is encrypted with Electron safeStorage, whose encryption key lives in the macOS keychain;
//   only the encrypted bytes are written to disk, in a file of their own (never in a project, the
//   workspace, the diagnostics log, or anything sent to the app window);
// - the app window is only ever told "a key is saved, ending …abcd";
// - if the keychain is not available the key is kept in memory for this session and not written at all.
const fs = require('node:fs/promises');
const PROVIDERS = ['anthropic', 'openai', 'gemini'];

// 0.15 (DS-04): an organisation can provide keys for everyone: IT places
//   /Library/Application Support/Video Catter/managed.json  =  {"ai": {"anthropic": "sk-…"}}
// (readable by users, writable only by admins, for example through device management). A person's own key wins.
// 0.15 (Win-fix 11): on Windows the organisation's file is %ProgramData%\Video Catter\managed.json (admin-writable only).
// The Mac path became C:\Library\…, a folder any local user can create, so someone else could plant a key.
const MANAGED_FILE = process.platform === 'win32' ? require('node:path').join(process.env.ProgramData || 'C:\\ProgramData', 'Video Catter', 'managed.json') : '/Library/Application Support/Video Catter/managed.json';
// 0.17: the same store also keeps the keys of the tools people connect (ElevenLabs, Higgsfield, Magnific) in a file of its own.
function createKeyStore({ file, safeStorage, managedFile = MANAGED_FILE, providers = PROVIDERS, minLength = 20 }) {
  const LIST = providers;
  const memory = new Map(); let saved = {}, managed = {};
  let known = null; const canEncrypt = () => { try { known = !!safeStorage?.isEncryptionAvailable(); } catch { known = false; } return known; };
  // Round 4, Phase K: on a Mac, asking safeStorage reads its key from the keychain, and after each update of an app
  // that is not signed with a Developer ID macOS asks the person first, with the main process frozen until they answer.
  // Showing the settings only needs a yes/no, and on a Mac the keychain is there, so the keychain is read only when a
  // key is saved or used.
  const keychainAnswer = () => known ?? (process.platform === 'darwin' && safeStorage ? true : canEncrypt());
  const check = provider => { if (!LIST.includes(provider)) throw Error('Unknown AI service.'); };
  const write = () => fs.writeFile(file, JSON.stringify(saved, null, 1), { mode: 0o600 });
  return {
    providers: LIST,
    async load() { try { const m = JSON.parse(await fs.readFile(managedFile, 'utf8')); managed = Object.fromEntries(LIST.filter(p => typeof m?.ai?.[p] === 'string' && m.ai[p].length >= 20).map(p => [p, m.ai[p].trim()])); } catch { managed = {}; } try { const data = JSON.parse(await fs.readFile(file, 'utf8')); saved = Object.fromEntries(LIST.filter(p => typeof data?.[p]?.data === 'string').map(p => [p, { data: data[p].data, hint: String(data[p].hint || '').slice(-4) }])); } catch { saved = {}; } },
    // What the window may know: whether a key exists, where it is kept, and its last four characters.
    status() { return { keychain: keychainAnswer(), keys: Object.fromEntries(LIST.map(p => [p, memory.has(p) ? { saved: true, kept: 'session', hint: memory.get(p).slice(-4) } : saved[p] ? { saved: true, kept: 'keychain', hint: saved[p].hint } : managed[p] ? { saved: true, kept: 'organisation', hint: managed[p].slice(-4) } : { saved: false }])), managed: Object.keys(managed) }; },
    async save(provider, key, remember = true) {
      check(provider); key = String(key || '').trim();
      if (key.length < minLength || key.length > 400 || /\s/.test(key)) throw Error('That does not look like an API key. Paste the whole key, with no spaces.');
      memory.delete(provider); delete saved[provider];
      if (remember && canEncrypt()) { saved[provider] = { data: safeStorage.encryptString(key).toString('base64'), hint: key.slice(-4) }; await write(); return { kept: 'keychain' }; }
      await write().catch(() => {}); memory.set(provider, key); return { kept: 'session' };
    },
    async clear(provider) { check(provider); memory.delete(provider); delete saved[provider]; await write(); },
    // Main-process use only.
    get(provider) {
      check(provider); if (memory.has(provider)) return memory.get(provider); if (!saved[provider]) return managed[provider] || null;
      try { return safeStorage.decryptString(Buffer.from(saved[provider].data, 'base64')); } catch { throw Error('The saved API key could not be read from the keychain. Enter it again in Settings → Draft with AI.'); }
    }
  };
}
module.exports = { createKeyStore, PROVIDERS };
