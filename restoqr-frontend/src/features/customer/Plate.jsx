import { DishIcon } from './icons.jsx';
import { onPhoto, thumbUrl } from './util.js';

/**
 * A round dish photo, or (when the dish has none) a soft tinted tile with the cloche icon: never an empty box. `className` sizes and
 * places it (it is a block, so pass `size-*`; add `absolute` classes to float it). `dim` is the sold-out look: grey and faded, still recognisable.
 * `edge` is the white rim's width class. `w`/`h` are the Cloudinary crop and the width/height attributes (they reserve the space, so the page never jumps). Decorative: the dish's name is written beside it.
 */
export default function Plate({ item, w = 200, h = 200, eager, dim, edge = 'border-4', className = '' }) {
  return (
    <span className={`dish-plate ${edge} ${className} ${dim ? 'dish-dim' : ''} ${item?.image ? 'photo-wait' : ''}`}>
      {item?.image ? (
        <img src={thumbUrl(item.image.url, w, h)} alt="" width={w} height={h} loading={eager ? 'eager' : 'lazy'} decoding="async" onLoad={onPhoto} onError={onPhoto} className="size-full object-cover" />
      ) : (
        <DishIcon className="dish-icon" />
      )}
    </span>
  );
}
