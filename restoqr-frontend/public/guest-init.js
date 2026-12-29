// Runs first on a guest's page (/r/...), blocking and same-origin like theme-init.js, so the CSP stays `script-src 'self'` and the
// guest's JS budget is not touched. Two jobs, both only on /r/... addresses (the staff app never gets them):
//  1. the browser's "install" offer (`beforeinstallprompt`) fires once, early: keep it on window.rqInstall so the install card
//     (src/features/customer/guestInstall.js) can use it whenever it shows, and tell it when it arrives ('rq-install' event);
//  2. point the page at the GUEST manifest (public/guest.webmanifest: opens the QR scanner at /r/scan, scope /r/) instead of the
//     staff one (opens /login, scope /), so what a guest installs is the scanner, never the staff app.
(function () {
  if (location.pathname.indexOf('/r/') !== 0) return;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    window.rqInstall = e;
    window.dispatchEvent(new Event('rq-install'));
  });
  window.addEventListener('appinstalled', function () {
    window.rqInstall = null;
    window.dispatchEvent(new Event('rq-install'));
  });
  // The staff manifest link is added after this script in <head>, so wait until the document has it.
  document.addEventListener('DOMContentLoaded', function () {
    var link = document.querySelector('link[rel="manifest"]');
    if (link) link.setAttribute('href', '/guest.webmanifest');
  });
})();
