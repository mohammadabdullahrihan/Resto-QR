// Only same-site paths: `from` comes from the URL, so it must never be an absolute or protocol-relative address.
// URL parsing silently drops tab/CR/LF, so "/\t/evil.example" would become "//evil.example": reject control
// characters and backslashes outright, then confirm the resolved origin is ours.
export const safePath = (from) => {
  if (typeof from !== 'string' || /[\u0000-\u001f\u007f\\]/.test(from) || !from.startsWith('/') || from.startsWith('//')) return '/';
  try {
    const u = new URL(from, window.location.origin);
    return u.origin === window.location.origin ? u.pathname + u.search + u.hash : '/';
  } catch {
    return '/';
  }
};
