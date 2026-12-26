import { useState } from 'react';
import { ImageOff } from 'lucide-react';
import { cx } from '../../../components/ui/index.js';
import { thumbnailUrl } from './upload.js';

/**
 * Fixed-size image box (no layout shift): the placeholder is always there, the picture fades in over it.
 * Tries the small Cloudinary rendition first and falls back to the original if the transform is refused.
 * `fit="contain"` shows the whole picture (a logo) instead of cropping it to fill the box. `fallback` is what shows when there is no picture or it fails to load (a logo falls back to initials). `icon` + `tinted` give a dish without a
 * photo a soft brand tile with a utensil icon instead of a grey "no image" box.
 */
export default function Thumb({ image, size = 128, alt = '', className, fit = 'cover', icon: Placeholder = ImageOff, tinted = false, fallback }) {
  const small = image?.url ? thumbnailUrl(image.url, size, fit === 'contain' ? 'fit' : 'fill') : null;
  const [state, setState] = useState({ for: small, src: small, failed: false });
  // A different image (replace / upload / remove) starts over; derived during render, no effect needed.
  const current = state.for === small ? state : { for: small, src: small, failed: false };
  if (current !== state) setState(current);
  const { src, failed } = current;

  return (
    <div
      className={cx(
        'flex shrink-0 items-center justify-center overflow-hidden',
        !/(^|\s)rounded-/.test(className ?? '') && 'rounded-md',
        tinted ? 'bg-brand-soft text-brand-soft-fg' : 'bg-surface-2 text-text-3',
        className,
      )}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={alt}
          width={image?.width ?? size}
          height={image?.height ?? size}
          loading="lazy"
          decoding="async"
          className={fit === 'contain' ? 'size-full object-contain' : 'size-full object-cover'}
          onError={() => setState(src !== image?.url ? { ...current, src: image?.url } : { ...current, failed: true })}
        />
      ) : (
        (fallback ?? <Placeholder aria-hidden="true" className="size-6" />)
      )}
    </div>
  );
}
