// 0.19 layout: the page area scrolls on its own now (layout-v19.css), so going to another page starts at its top,
// as it did when the whole window scrolled.
(() => {
  const app = document.querySelector('#visor-app'); if (!app) return;
  app.addEventListener('click', e => {
    if (!e.target.closest?.('.v-nav [data-route], [data-action^="go-"]')) return;
    requestAnimationFrame(() => { const box = document.querySelector('#v-content')?.parentElement; if (box) box.scrollTop = 0; });
  }, true);
})();
