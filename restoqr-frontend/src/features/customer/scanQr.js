// The in-app QR scanner (D99): what a scanned code may do, and whether this phone can scan at all.
// Kept free of React so it is easy to test. A scanned code is NEVER followed as an address: only the path of a RestoQR table QR
// (/r/<slug>/t/<token>) is taken out of it and opened on this same site, so a QR that points anywhere else is simply "not ours".

const TABLE_PATH = /^\/r\/([a-z0-9-]{3,60})\/t\/([A-Za-z0-9_-]{8,64})\/?$/;

/** The on-site path of a RestoQR table or takeaway QR, or null when the text is anything else (another site, a menu PDF, plain text). */
export function tablePathFromQr(text) {
  if (typeof text !== 'string' || text.length > 400) return null;
  let url;
  try {
    url = new URL(text.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const m = TABLE_PATH.exec(url.pathname);
  return m ? `/r/${m[1]}/t/${m[2]}` : null;
}

/**
 * 'ok' when this browser can read QR codes by itself: a camera, and the browser's own `BarcodeDetector` (Chrome on Android; no
 * library is downloaded). iPhone Safari has no such reader: there the guest scans with the phone's camera app, as before.
 */
export function scannerSupport() {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return 'no-camera';
  if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return 'no-detector';
  return 'ok';
}
