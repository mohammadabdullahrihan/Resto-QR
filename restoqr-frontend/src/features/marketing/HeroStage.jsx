import { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BellRing, Plus } from 'lucide-react';
import { Badge, PriceTag, StatusChip, cx } from '../../components/ui/index.js';
import { m, useOnScreen, useReducedMotion } from '../../components/motion/index.js';
import { Line } from './ProductPreview.jsx';
import { Plate } from './HeroPhones.jsx';
import { photo } from './site.js';

// The big hero picture (D44). A stage about 34 rem tall: the guest's menu in front, the kitchen ticket and the bill fanned behind it,
// round dish photos and live status chips floating around them. Four kinds of motion, each on its own element so none fights another:
//   1. a spring "pop" when the piece arrives (one after another),
//   2. a slow bob that never stops (each piece has its own length and delay, so the stage never repeats in step),
//   3. a mouse parallax: the nearer a piece is, the further it follows the pointer. It is done with two CSS variables on the stage that a small
//      easing loop moves toward the pointer (no React render on a mouse move, so nothing shakes); mouse only, touch and "reduce motion" skip it,
//   4. a hover pop: the piece under the pointer eases up, grows a little and comes in front of its neighbours, and its shadow deepens.
// The hover is caught by a still box around each piece, so the piece lifting away from the pointer never makes it flicker.
// Decorative for assistive tech (the caller reads the same thing in the text beside it). Flat tones from the tokens, no 3D engine, no gradients.
// Reduced motion: MotionConfig turns the travel off and the pieces simply appear.

/** Parallax + arrival + hover pop. `depth` is a level 1-5 (see hero-d-* in index.css): the higher, the further it follows the mouse. */
function Layer({ depth, order = 0, className, tilt, children }) {
  return (
    <div className={cx('hero-layer absolute', `hero-d-${depth}`, className)}>
      <m.div
        initial={{ opacity: 0, scale: 0.8, y: 28 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 170, damping: 17, delay: 0.1 + order * 0.09 }}
        data-motion
      >
        <div className={tilt}>
          <m.div className="group" initial="rest" animate="rest" whileHover="hover" data-motion>
            <m.div variants={{ rest: { y: 0, scale: 1 }, hover: { y: -10, scale: 1.04 } }} transition={{ type: 'spring', stiffness: 150, damping: 22 }} data-motion>
              {children}
            </m.div>
          </m.div>
        </div>
      </m.div>
    </div>
  );
}

/** The endless slow float: up and down, with a hair of sway. */
function Bob({ amp = 8, dur = 6, delay = 0, children }) {
  const ref = useRef(null);
  const seen = useOnScreen(ref);
  // Off screen it settles and stops: an endless animation nobody can see only costs battery.
  return (
    <m.div
      ref={ref}
      animate={seen ? { y: [0, -amp, 0], rotate: [-0.6, 0.6, -0.6] } : { y: 0, rotate: 0 }}
      transition={seen ? { duration: dur, delay, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.3 }}
      data-motion
    >
      {children}
    </m.div>
  );
}

/** A round dish photo on its own (the ones in the cards use `Plate`, which breaks out of its card). */
function Dish({ name, size }) {
  return <img src={photo(name)} width={320} height={320} alt="" decoding="async" className={cx('rounded-full border-4 border-surface bg-surface object-cover elevate-lg transition-lift group-hover:elevate-raised', size)} />;
}

/** A pill that floats beside the cards: a live status or a sum. */
function Chip({ children }) {
  return <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-full bg-surface px-3 py-2 text-sm font-medium text-text elevate-md transition-lift group-hover:elevate-raised">{children}</span>;
}

/** The phone-like frame every screen sits in. */
function Screen({ className, children }) {
  return (
    <div data-ui className={cx('rounded-3xl border-2 border-bezel-edge bg-bezel p-2 elevate-lg transition-lift group-hover:elevate-raised', className)}>
      <div className="flex flex-col gap-3 rounded-2xl bg-bg p-3">{children}</div>
    </div>
  );
}

function MenuScreen() {
  const { t } = useTranslation();
  return (
    <Screen className="w-64">
      <div className="flex items-center justify-between">
        <span className="font-bold text-primary">{t('app.name')}</span>
        <Badge tone="brand">{t('marketing.preview.table')}</Badge>
      </div>
      <p className="text-sm font-medium text-text-2">{t('marketing.preview.cat1')}</p>
      <div className="relative mt-12 rounded-2xl bg-surface p-3 pt-14">
        <Plate name="kacchi-biryani" className="-top-12 left-1/2 size-28 -translate-x-1/2" tilt={-6} />
        <p className="text-center text-base font-bold text-text">{t('marketing.preview.dish1')}</p>
        <div className="mt-2 flex items-center justify-between">
          <PriceTag paisa={35000} size="sm" />
          <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-text">
            <Plus className="size-4" />
          </span>
        </div>
      </div>
      {[
        ['mango-lassi', 'dish3', 9000],
        ['fried-hilsa', 'dish2', 28000],
      ].map(([img, key, paisa]) => (
        <div key={key} className="flex items-center gap-3 rounded-2xl bg-surface p-2">
          <img src={photo(img)} width={320} height={320} alt="" decoding="async" className="size-12 shrink-0 rounded-full object-cover" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-text">{t(`marketing.preview.${key}`)}</p>
            <PriceTag paisa={paisa} size="sm" />
          </div>
        </div>
      ))}
      <div className="flex h-11 items-center justify-between rounded-xl bg-primary px-4 text-sm font-medium text-primary-text">
        <span>{t('marketing.preview.cart')}</span>
        <span className="font-bold tabular-nums">৳720</span>
      </div>
    </Screen>
  );
}

function TicketScreen() {
  const { t } = useTranslation();
  return (
    <Screen className="w-52">
      <div className="flex items-center justify-between">
        <span className="font-bold text-text">{t('marketing.preview.kitchenTitle')}</span>
        <Badge tone="brand">2</Badge>
      </div>
      <div className="space-y-3 rounded-2xl bg-surface p-3">
        <span className="block whitespace-nowrap text-base font-bold text-text">{t('marketing.preview.ticket')}</span>
        <StatusChip status="confirmed" />
        <div className="space-y-1 text-sm text-text">
          <p>{t('marketing.preview.item1')}</p>
          <p>{t('marketing.preview.item2')}</p>
          <p className="w-fit rounded-md bg-warning-bg px-2 text-warning">{t('marketing.preview.note')}</p>
        </div>
        <span className="flex h-11 items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-text">{t('marketing.preview.start')}</span>
      </div>
    </Screen>
  );
}

function BillScreen() {
  const { t } = useTranslation();
  return (
    <Screen className="w-52">
      <span className="font-bold text-text">{t('marketing.preview.cashierTitle')}</span>
      <div className="space-y-2 rounded-2xl bg-surface p-3">
        <Line label={t('marketing.preview.subtotal')} value="৳720" />
        <Line label={t('marketing.preview.vat')} value="৳36" />
        <Line label={t('marketing.preview.service')} value="৳36" />
        <div className="pt-1">
          <Line label={t('marketing.preview.total')} value="৳792" strong />
        </div>
      </div>
      <div className="flex gap-2">
        <span className="flex h-11 flex-1 items-center justify-center rounded-xl bg-primary text-sm font-medium text-primary-text">{t('marketing.preview.cash')}</span>
        <span className="flex h-11 flex-1 items-center justify-center rounded-xl bg-surface text-sm text-text">{t('marketing.preview.bkash')}</span>
      </div>
    </Screen>
  );
}

export default function HeroStage() {
  const reduce = useReducedMotion();
  const stage = useRef(null);
  const onScreen = useOnScreen(stage);
  const target = useRef({ x: 0, y: 0 });
  const current = useRef({ x: 0, y: 0 });
  const frame = useRef(0);

  // Ease the two CSS variables toward the pointer, a little each frame, and stop when they have arrived.
  const tick = useCallback(function step() {
    const c = current.current;
    const t = target.current;
    c.x += (t.x - c.x) * 0.08;
    c.y += (t.y - c.y) * 0.08;
    stage.current?.style.setProperty('--hero-x', c.x.toFixed(3));
    stage.current?.style.setProperty('--hero-y', c.y.toFixed(3));
    frame.current = Math.abs(t.x - c.x) > 0.002 || Math.abs(t.y - c.y) > 0.002 ? requestAnimationFrame(step) : 0;
  }, []);
  const kick = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(tick);
  }, [tick]);

  const onMove = useCallback(
    (e) => {
      if (reduce || e.pointerType !== 'mouse') return;
      const box = e.currentTarget.getBoundingClientRect();
      target.current = { x: ((e.clientX - box.left) / box.width - 0.5) * 2, y: ((e.clientY - box.top) / box.height - 0.5) * 2 };
      kick();
    },
    [reduce, kick],
  );
  const onLeave = useCallback(() => {
    target.current = { x: 0, y: 0 };
    kick();
  }, [kick]);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  return (
    <div ref={stage} aria-hidden="true" onPointerMove={onMove} onPointerLeave={onLeave} className="relative isolate mx-auto h-136 w-full max-w-7xl md:h-144 lg:h-136">
      {/* The warm ground is the section behind (full width); these breathing discs sit on it, flat tones only. */}
      <m.div className="absolute -top-10 right-1/6 size-72 rounded-full bg-brand-soft-2 lg:size-96" animate={onScreen ? { scale: [1, 1.08, 1] } : { scale: 1 }} transition={onScreen ? { duration: 9, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.3 }} data-motion />
      <m.div className="absolute -bottom-10 left-1/6 size-64 rounded-full bg-brand-soft-2 lg:size-80" animate={onScreen ? { scale: [1.06, 1, 1.06] } : { scale: 1 }} transition={onScreen ? { duration: 11, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.3 }} data-motion />

      {/* Far pieces first (they move least), the nearest last. Desktop and tablet show all of it; a phone keeps the menu and the floaters. */}
      <Layer depth={1} order={1} className="left-2 top-28 max-md:hidden lg:left-1/5 lg:top-28" tilt="-rotate-6">
        <Bob amp={7} dur={7} delay={0.6}>
          <TicketScreen />
        </Bob>
      </Layer>
      <Layer depth={1} order={2} className="right-2 top-36 max-md:hidden lg:right-1/5 lg:top-32" tilt="rotate-6">
        <Bob amp={9} dur={8} delay={1.4}>
          <BillScreen />
        </Bob>
      </Layer>

      <Layer depth={2} order={0} className="left-1/2 top-6 -ml-32" tilt="-rotate-2">
        <Bob amp={8} dur={6}>
          <MenuScreen />
        </Bob>
      </Layer>

      {/* Floaters: dish photos and live chips, each at its own depth, size and rhythm. */}
      <Layer depth={4} order={3} className="-left-2 top-4 max-md:left-1 lg:left-6 lg:top-10">
        <Bob amp={12} dur={5.5}>
          <Dish name="tehari" size="size-14 md:size-20 lg:size-32" />
        </Bob>
      </Layer>
      <Layer depth={4} order={4} className="-right-1 top-2 max-md:right-1 lg:right-10 lg:top-6">
        <Bob amp={10} dur={6.5} delay={0.8}>
          <Dish name="samosa" size="size-12 md:size-16 lg:size-28" />
        </Bob>
      </Layer>
      <Layer depth={3} order={5} className="bottom-4 left-2 max-md:bottom-2 lg:bottom-6 lg:left-12">
        <Bob amp={14} dur={7.5} delay={0.3}>
          <Dish name="fried-hilsa" size="size-20 md:size-28 lg:size-36" />
        </Bob>
      </Layer>
      <Layer depth={4} order={6} className="bottom-2 right-4 max-md:right-1 lg:bottom-8 lg:right-14">
        <Bob amp={11} dur={6} delay={1.1}>
          <Dish name="gulab-jamun" size="size-16 md:size-24 lg:size-32" />
        </Bob>
      </Layer>
      <Layer depth={3} order={7} className="bottom-2 left-28 max-md:hidden lg:bottom-10 lg:left-1/4" tilt="-rotate-3">
        <Bob amp={9} dur={5} delay={0.5}>
          <Dish name="prawn-malaikari" size="size-20 lg:size-28" />
        </Bob>
      </Layer>

      <Layer depth={5} order={8} className="left-2 top-20 max-md:hidden lg:left-1/5 lg:top-10" tilt="-rotate-3">
        <Bob amp={7} dur={5.2} delay={0.2}>
          <Chip>
            <BellRing className="size-4 text-primary" />
            <StatusChip status="placed" />
          </Chip>
        </Bob>
      </Layer>
      <Layer depth={5} order={9} className="right-4 top-24 max-md:hidden lg:right-1/4 lg:top-16" tilt="rotate-3">
        <Bob amp={8} dur={6.2} delay={0.9}>
          <Chip>
            <StatusChip status="preparing" />
          </Chip>
        </Bob>
      </Layer>
      <Layer depth={5} order={10} className="bottom-20 right-10 max-md:hidden lg:bottom-12 lg:right-1/4" tilt="rotate-2">
        <Bob amp={9} dur={5.8} delay={1.6}>
          <Chip>
            <StatusChip status="paid" />
            <span className="font-bold tabular-nums">৳792</span>
          </Chip>
        </Bob>
      </Layer>
    </div>
  );
}
