import { GROUP_DISCOUNT_TIERS } from '../../lib/pricing.js';

// The quick questions and their fixed answers (docs/02 H11). A chip is answered from the app's own strings with NO model call: free, exact,
// and the same words every time. Nothing is invented here: the figures come from the live offer endpoint, from `lib/pricing.js` (the package
// tiers) and from the pricing page's own strings (so a price changed there changes here too). What is not built yet says so ("আসছে").

/** The chips, in the order shown. `chat.chips.<id>` is the question, `chat.answers.<id>` its answer. */
export const CHIPS = ['price', 'what', 'order', 'pay', 'outlets', 'setup', 'offline', 'privacy', 'start'];

/** Paisa -> "৳1,499": taka with thousands separators, the way the pricing page's own text writes them (so the chat never says ৳5000 beside ৳5,000). */
const taka = (paisa) => {
  const whole = Math.floor(paisa / 100);
  const rest = paisa % 100;
  return `৳${whole.toLocaleString('en-US')}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
};

/** "৳5,000" or "+৳1,000" (a price string from the pricing page) -> paisa. */
const paisaOf = (text) => Number(String(text).replace(/\D/g, '')) * 100;

/** A list of strings under `key` (an array in the locale file), with the variables filled in. */
const listOf = (t, key, vars) => {
  const value = t(key, { returnObjects: true, ...vars });
  return Array.isArray(value) ? value : [String(value)];
};
const paragraphs = (t, key, vars) => listOf(t, key, vars).map((p) => ({ p }));

/**
 * The answer to a chip as blocks: { p } a paragraph, { list, ordered } a list, { price } the price card, { link } an in-app link.
 * `offer` is the running offer from `usePublicOffer` (already checked as not ended) or null.
 */
export function answerBlocks(id, t, offer) {
  const setupPaisa = paisaOf(t('marketing.pricing.fees.setup.price'));
  const outletPaisa = paisaOf(t('marketing.pricing.fees.outlet.price'));
  const vars = { setup: taka(setupPaisa), outlet: taka(outletPaisa), three: taka(setupPaisa + 2 * outletPaisa) };

  switch (id) {
    case 'price': {
      const price = offer
        ? { regular: taka(offer.regularPaisa), now: taka(offer.offerPaisa), percent: Number.isFinite(offer.percentOff) ? offer.percentOff : null }
        : { regular: t('marketing.pricing.price'), now: null, percent: null };
      return [{ p: t(offer ? 'chat.answers.price.offerIntro' : 'chat.answers.price.intro') }, { price }, ...paragraphs(t, 'chat.answers.price.more', vars)];
    }
    case 'what':
    case 'pay':
    case 'setup':
    case 'offline':
      return paragraphs(t, `chat.answers.${id}`, vars);
    case 'order':
      return [{ p: t('chat.answers.order.intro') }, { list: listOf(t, 'chat.answers.order.steps'), ordered: true }];
    case 'outlets': {
      const tiers = [...GROUP_DISCOUNT_TIERS].sort((a, b) => a.minLocations - b.minLocations).map((tier) => t('chat.answers.outlets.tier', { min: tier.minLocations, percent: tier.percent }));
      return [...paragraphs(t, 'chat.answers.outlets.intro', vars), { list: tiers, ordered: false }, { p: t('chat.answers.outlets.outro') }];
    }
    case 'privacy':
      return [...paragraphs(t, 'chat.answers.privacy.intro'), { link: { to: '/privacy', label: t('chat.answers.privacy.link') } }];
    case 'start':
      return [
        { p: t('chat.answers.start.intro') },
        { list: listOf(t, 'chat.answers.start.steps'), ordered: true },
        { p: t('chat.answers.start.outro') },
        { link: { to: '/register', label: t('chat.answers.start.register') } },
        { link: { to: '/contact', label: t('chat.answers.start.contact') } },
      ];
    default:
      return [];
  }
}

/** The blocks as plain text, for the history the model sees. */
export function plainOf(blocks) {
  return blocks
    .map((b) => {
      if (b.p) return b.p;
      if (b.list) return b.list.map((line, i) => (b.ordered ? `${i + 1}. ${line}` : `- ${line}`)).join('\n');
      if (b.price) return b.price.now ? `${b.price.now} (${b.price.regular})` : b.price.regular;
      return '';
    })
    .filter(Boolean)
    .join('\n');
}
