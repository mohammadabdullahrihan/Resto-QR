import { useReducedMotion } from '../../components/motion/index.js';
import { useNow } from '../../lib/useNow.js';

/**
 * Time left until `endsAt` (an ISO string), against the server's clock (`offsetMs`). Ticks every second; for someone who asked for less motion it
 * ticks once a minute and `showSeconds` is false, so nothing on the page keeps flicking.
 */
export function useCountdown(endsAt, offsetMs = 0) {
  const calm = useReducedMotion();
  const now = useNow(calm ? 60_000 : 1000);
  const left = Math.max(0, Date.parse(endsAt) - (now + offsetMs));
  const s = Math.floor(left / 1000);
  return { done: left <= 0, days: Math.floor(s / 86_400), hours: Math.floor((s % 86_400) / 3600), minutes: Math.floor((s % 3600) / 60), seconds: s % 60, showSeconds: !calm };
}
