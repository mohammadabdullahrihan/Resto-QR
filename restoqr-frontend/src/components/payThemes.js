// The two payment wallets' looks, as whole class names (Tailwind must see them). Colours are the D68 tokens in index.css, which switch with the theme.
export const WALLET = {
  bkash: {
    band: 'bg-bkash text-bkash-fg',
    fill: 'bg-bkash text-bkash-fg',
    soft: 'bg-bkash-soft',
    ink: 'text-bkash-ink',
    edge: 'border-bkash',
    edgeSoft: 'border-bkash/30',
  },
  nagad: {
    band: 'bg-nagad text-nagad-fg',
    fill: 'bg-nagad text-nagad-fg',
    soft: 'bg-nagad-soft',
    ink: 'text-nagad-ink',
    edge: 'border-nagad',
    edgeSoft: 'border-nagad/30',
  },
};

/** The wallet's look, or the bKash one for a method this screen does not know (a new method must never break the page). */
export const walletOf = (method) => WALLET[method] ?? WALLET.bkash;
