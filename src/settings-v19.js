/* 0.19: Settings redesign. The pages are drawn by shell.js (layout, General, Appearance, Storage, About),
   runtime-v14.js (AI that edits), ai-tools-v17.js (Media you generate) and runtime-v13.js (Assistant apps);
   the look is in settings-v19.css. If Settings was already showing before every script had loaded, fill it now. */
(() => {
  'use strict';
  if (new URLSearchParams(location.search).has('render')) return;
  if (document.querySelector('.v19-settings')) { window.connectorSettingsV13?.(); window.aiSettingsV14?.(); }
})();
