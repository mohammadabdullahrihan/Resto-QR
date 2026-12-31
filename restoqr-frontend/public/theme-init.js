// Runs before first paint (blocking, same-origin so the CSP stays `script-src 'self'`): picks the
// stored theme, or the system one (light for a guest page with no saved choice), so there is no light/dark flash. Keep in sync with src/lib/theme.js.
(function () {
  try {
    var pref = localStorage.getItem('theme');
    // A guest on a table-QR page (/r/...) with no saved choice gets light, whatever the phone's setting (D106); staff follow the system.
    if (pref === null && location.pathname.indexOf('/r/') === 0) pref = 'light';
    var dark = pref === 'dark' || ((pref === null || pref === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
