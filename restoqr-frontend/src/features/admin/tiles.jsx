import { BadgeCheck, ChefHat, Crown, ConciergeBell, UtensilsCrossed, Wallet } from 'lucide-react';
import { cx, initialsOf, TONES } from '../../components/ui/index.js';
import SoftCard from '../../components/staff/SoftCard.jsx';
import Thumb from './catalog/Thumb.jsx';

// Small visual pieces shared by the owner/manager and super-admin screens: a soft icon tile, a rounded initials/logo tile and the
// little photo mosaic that stands in for a menu category. Whole class names so Tailwind sees them.

const ICON_SIZES = { sm: ['size-10', 'size-5'], md: ['size-12', 'size-6'], lg: ['size-16', 'size-8'] };

/** A lucide icon on a soft tinted rounded tile (the section/row marker). Decorative: the words beside it carry the meaning. */
export function IconBadge({ icon: Icon, tone = 'brand', size = 'md', className }) {
  const [box, glyph] = ICON_SIZES[size];
  return (
    <span aria-hidden="true" className={cx('inline-flex shrink-0 items-center justify-center rounded-2xl', box, TONES[tone] ?? TONES.brand, className)}>
      <Icon className={glyph} strokeWidth={1.75} />
    </span>
  );
}

const TILE_SIZES = { sm: 'size-10 text-sm', md: 'size-12 text-lg', lg: 'size-16 text-2xl' };
const PALETTE = ['brand', 'success', 'info', 'violet', 'teal', 'warning'];
const toneOf = (name) => PALETTE[[...name].reduce((n, ch) => (n * 31 + ch.codePointAt(0)) % 997, 7) % PALETTE.length];

/**
 * A restaurant: its logo (shown whole, on a pale tile) or, without one, the initials of its name on a tinted rounded tile.
 * Decorative: the name is always written next to it.
 */
export function InitialsTile({ name = '', image, size = 'md', className }) {
  const box = cx('shrink-0 rounded-2xl ring-2 ring-surface', TILE_SIZES[size], className);
  const initials = (
    <span aria-hidden="true" className={cx(box, 'inline-flex select-none items-center justify-center font-bold', TONES[toneOf(name)])}>
      {initialsOf(name)}
    </span>
  );
  // A logo that fails to load (a dead link) must not leave a blank grey square: it falls back to the initials.
  const inner = (
    <span aria-hidden="true" className={cx('flex size-full select-none items-center justify-center rounded-xl font-bold', TONES[toneOf(name)])}>
      {initialsOf(name)}
    </span>
  );
  if (image?.url) return <Thumb image={image} size={160} fit="contain" fallback={inner} className={cx(box, 'rounded-2xl bg-surface-2 p-1')} />;
  return initials;
}

const COVER_SIZES = { sm: 'size-12', md: 'size-16', lg: 'size-16 sm:size-20' };

/**
 * The cover of a menu category, made from its first dishes' photos: one photo fills it, two sit side by side, three or more make a
 * 2x2 mosaic. A category with no photo yet gets the tinted plate tile. Decorative (the category name is written beside it).
 */
export function CategoryCover({ items = [], size = 'md', className }) {
  const photos = items.filter((i) => i.image?.url).slice(0, 4);
  const box = cx('shrink-0 overflow-hidden rounded-2xl bg-brand-soft ring-2 ring-surface', COVER_SIZES[size], className);
  if (photos.length === 0) {
    return (
      <span aria-hidden="true" className={cx(box, 'flex items-center justify-center text-brand-soft-fg')}>
        <UtensilsCrossed className="size-1/2" strokeWidth={1.75} />
      </span>
    );
  }
  const cells = photos.length === 1 ? photos.slice(0, 1) : photos.length === 2 ? photos : photos.length === 3 ? photos.slice(0, 2).concat(photos[2]) : photos;
  return (
    <span aria-hidden="true" className={cx(box, 'grid gap-px', photos.length === 1 ? 'grid-cols-1' : 'grid-cols-2', photos.length === 2 && 'grid-rows-1')}>
      {cells.map((item, i) => (
        <Thumb key={item.id ?? i} image={item.image} size={96} className={cx('size-full rounded-none', photos.length === 3 && i === 2 && 'col-span-2')} />
      ))}
    </span>
  );
}

// One look per role, used by the staff cards, the avatars and the role badges: a tone from the shared set and an icon.
export const ROLE_LOOK = {
  owner: { tone: 'brand', icon: Crown },
  manager: { tone: 'violet', icon: BadgeCheck },
  cashier: { tone: 'teal', icon: Wallet },
  waiter: { tone: 'info', icon: ConciergeBell },
  kitchen: { tone: 'warning', icon: ChefHat },
};

/** A soft card for one group of settings (or any form section): an icon tile, a title with one muted line, then the content. */
export function SectionCard({ icon, tone = 'brand', title, hint, children, className }) {
  return (
    <SoftCard className={className} innerClassName="space-y-4 p-4 md:p-5">
      <div className="flex items-start gap-3">
        <IconBadge icon={icon} tone={tone} />
        <div className="min-w-0 flex-1">
          <h2 className="type-subheading text-text">{title}</h2>
          {hint && <p className="type-meta">{hint}</p>}
        </div>
      </div>
      {children}
    </SoftCard>
  );
}
