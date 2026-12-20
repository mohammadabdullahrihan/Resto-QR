// Only same-site paths: `from` comes from the URL, so it must never be an absolute or protocol-relative address.
// URL parsing silently drops tab/CR/LF, so "/\t/evil.example" would become "//evil.example": reject control
// characters and backslashes outright, then confirm the resolved origin is ours.
const hasUnsafeChar = (s) => {
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c <= 0x1f || c === 0x7f || c === 0x5c) return true; // control characters and backslash
  }
  return false;
};

export const safePath = (from) => {
  if (typeof from !== 'string' || hasUnsafeChar(from) || !from.startsWith('/') || from.startsWith('//')) return '/';
  try {
    const u = new URL(from, window.location.origin);
    return u.origin === window.location.origin ? u.pathname + u.search + u.hash : '/';
  } catch {
    return '/';
  }
};
