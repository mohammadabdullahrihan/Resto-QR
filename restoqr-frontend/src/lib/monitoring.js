// Error reporting seam. Until Sentry is wired (P3-23) this only logs; everything that should be
// reported already goes through captureException, so turning Sentry on changes nothing else.
let sink = null;
export const setMonitoringSink = (fn) => {
  sink = fn;
};
export function captureException(err, context) {
  if (sink) sink(err, context);
  else if (import.meta.env.DEV) console.error(err, context);
}
