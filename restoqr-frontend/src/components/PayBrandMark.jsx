import { useState } from 'react';
import { cx } from './ui/index.js';

// The wallets' logos (public/brand/pay/*.webp; sources and the terms of use in public/brand/pay/README.txt).
// Both are full-colour logos on a white plate. The only exception is `onBand` on a bKash-coloured band: there the white version (bkash.webp) sits bare.
const LOGOS = {
  bkash: { src: '/brand/pay/bkash-color.webp', width: 640, height: 296, plate: 'bg-logo-plate ring-1 ring-border-soft' },
  nagad: { src: '/brand/pay/nagad.webp', width: 640, height: 166, plate: 'bg-logo-plate ring-1 ring-border-soft' },
};
const SIZES = {
  sm: 'h-8 w-20 rounded-lg p-1.5',
  md: 'h-12 w-28 rounded-xl p-2',
  lg: 'h-14 w-36 rounded-xl p-2.5',
};

/**
 * A payment wallet's logo on its plate, in a fixed box (no layout shift). `name` is the wallet's name in words: it is the alt text, or,
 * when the picture cannot be loaded, the text shown in its place. `decorative` (repeated small marks whose row already says the name) sets alt="".
 * `onBand` is for a band that is already in the wallet's colour: the white bKash logo then needs no plate of its own (Nagad's still does).
 * `eager` loads the picture at once (the method cards); the rest are lazy.
 */
export default function PayBrandMark({ method, name, size = 'md', decorative = false, onBand = false, eager = false, className }) {
  const [failed, setFailed] = useState(false);
  const logo = LOGOS[method];
  const box = cx('inline-flex shrink-0 select-none items-center justify-center overflow-hidden', SIZES[size] ?? SIZES.md);
  if (!logo || failed) {
    return (
      <span className={cx(box, 'bg-surface-2 text-center text-sm font-bold text-text', className)} aria-hidden={decorative || undefined}>
        {name}
      </span>
    );
  }
  const bare = onBand && method === 'bkash';
  const src = bare ? '/brand/pay/bkash.webp' : logo.src;
  const [w, h] = bare ? [536, 252] : [logo.width, logo.height];
  return (
    <span className={cx(box, bare ? 'px-0' : logo.plate, className)}>
      <img
        src={src}
        alt={decorative ? '' : (name ?? '')}
        width={w}
        height={h}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        draggable="false"
        onError={() => setFailed(true)}
        className="size-full object-contain"
      />
    </span>
  );
}
