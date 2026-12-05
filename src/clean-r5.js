// Round 5: clean-up after the product audit (Video-Catter-Round-5.md). Loaded last.
(() => {
  const root = document.querySelector('#visor-app'); if (!root) return;
  // A2: on a Mac the window buttons sit in the app's top row, which leaves room for them
  root.classList.add('plat-' + (window.native?.platform || 'web'));
  // A8: a name that was cut short shows in full on hover
  document.addEventListener('mouseover', e => { const h = e.target.closest?.('.v10-project h3, #vv-editor .projecttitle'); if (h && h.scrollWidth > h.clientWidth && h.title !== h.textContent) h.title = h.textContent; });
})();
