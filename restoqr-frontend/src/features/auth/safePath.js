// Only same-site paths: `from` comes from the URL, so it must never be an absolute or protocol-relative address.
export const safePath = (from) => (typeof from === 'string' && /^\/(?![/\\])/.test(from) ? from : '/');
