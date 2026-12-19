// Runs before first paint (blocking, same-origin so the CSP stays `script-src 'self'`): picks the
// stored theme, or the system one, so there is no light/dark flash. Keep in sync with src/lib/theme.js.
(function () {
  try {
    var pref = localStorage.getItem('theme');
    var dark = pref === 'dark' || ((pref === null || pref === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
