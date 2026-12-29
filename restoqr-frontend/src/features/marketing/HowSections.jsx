import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { cx } from '../../components/ui/index.js';
import { ProgressFill, useScrollProgress } from '../../components/motion/index.js';
import { Group, GroupItem, Heading, Rise, Section, SOFT_CARD } from './blocks.jsx';
import RoleBadge from './RoleBadge.jsx';
import { StageTicket } from './ProductPreview.jsx';
import { BillScene, GuestScene, KitchenScene, WaiterScene } from './Scenes.jsx';
import { ROLES, STEPS } from './site.js';

/**
 * Four stages, one order. The stage titles are real buttons (a list that expands the chosen one) and the ticket on the right is the
 * app's own order card in that stage's status. Where there is room the section is pinned while the page scrolls and the scroll
 * position picks the stage; picking by hand works everywhere. The page's h1 is this section's title, the stages are its h2s.
 */
export function HowItWorks() {
  const { t } = useTranslation();
  const [stage, setStage] = useState(0);
  const track = useRef(null);
  const pin = useRef(null);
  const progress = useScrollProgress(track, ['start start', 'end end']);

  useEffect(() => {
    const trackEl = track.current;
    const pinEl = pin.current;
    if (!trackEl || !pinEl) return undefined;
    let raf = 0;
    const update = () => {
      raf = 0;
      if (getComputedStyle(pinEl).position !== 'sticky') return;
      const r = trackEl.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      if (total <= 0) return;
      const p = Math.min(Math.max(-r.top / total, 0), 0.999);
      setStage(Math.floor(p * STEPS.length));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section id="how" ref={track} className="s3-track scroll-mt-16">
      <div ref={pin} className="s3-pin py-12 md:py-16">
        <div className="mx-auto w-site px-4 md:px-6">
          <Heading as="h1" inView={false} title={t('marketing.how.title')} subtitle={t('marketing.how.subtitle')} />
          <div className="mt-10 grid gap-8 lg:mt-12 lg:grid-cols-12 lg:items-center lg:gap-12">
            <div className="relative lg:col-span-6 lg:pl-6">
              <span aria-hidden="true" className="absolute inset-y-0 left-0 hidden w-1 overflow-hidden rounded-full bg-brand-soft-2 lg:block">
                <ProgressFill progress={progress} axis="y" className="absolute inset-0 origin-top rounded-full bg-primary" />
              </span>
            <Rise as="ol" aria-label={t('marketing.how.pick')}>
              {STEPS.map((key) => {
                const i = STEPS.indexOf(key);
                const on = stage === i;
                return (
                  <li key={key}>
                    <h2>
                      <button
                        type="button"
                        aria-expanded={on}
                        aria-controls={`how-${key}`}
                        onClick={() => setStage(i)}
                        className={cx('min-h-12 w-full rounded-xl py-1 text-left text-3xl font-bold leading-normal transition-ui', on ? 'text-text' : 'text-text-3 hover:text-text')}
                      >
                        {t(`marketing.how.${key}.title`)}
                      </button>
                    </h2>
                    <div id={`how-${key}`} className="s3-collapse" data-open={on} inert={!on}>
                      <div>
                        <p className="w-readable pb-4 pt-1 text-lg text-text-2">{t(`marketing.how.${key}.body`)}</p>
                      </div>
                    </div>
                  </li>
                );
              })}
            </Rise>
            </div>
            <Rise aria-hidden="true" className="max-lg:order-first lg:col-span-6">
              <div className="rounded-3xl border-2 border-bezel-edge bg-bezel p-4 elevate-lg md:p-8">
                <StageTicket stage={stage} />
              </div>
            </Rise>
          </div>
        </div>
      </div>
    </section>
  );
}

const SCENES = [GuestScene, WaiterScene, KitchenScene, BillScene];

/** One illustrated screen per step, side by side: what the guest, the waiter, the kitchen and the cashier see, with real dish photos. */
export function StepScenes() {
  const { t } = useTranslation();
  return (
    <Section tone="soft">
      <Heading title={t('marketing.scene.howTitle')} subtitle={t('marketing.scene.howSubtitle')} />
      <Group as="ol" className="mt-12 grid gap-6 md:grid-cols-2 md:gap-8">
        {STEPS.map((key, i) => {
          const Scene = SCENES[i];
          return (
            <GroupItem as="li" key={key} className={cx(SOFT_CARD, 'flex flex-col bg-surface')}>
              <p className="text-base text-text-2">{t('marketing.how.stepLabel', { n: i + 1 })}</p>
              <h3 className="text-xl font-bold leading-normal text-text">{t(`marketing.how.${key}.title`)}</h3>
              <div aria-hidden="true" className="mt-6 flex-1">
                <Scene className="w-full" />
              </div>
            </GroupItem>
          );
        })}
      </Group>
    </Section>
  );
}

/** The five roles, each a soft card with its three lines. Role names are h3 under the section's h2. */
export function RoleCards() {
  const { t } = useTranslation();
  return (
    <Section tone="alt">
      <Heading title={t('marketing.roles.title')} subtitle={t('marketing.roles.subtitle')} />
      <Group as="ul" className="mt-12 grid gap-6 lg:grid-cols-6">
        {ROLES.map((key, i) => (
          <GroupItem as="li" key={key} className={cx(SOFT_CARD, 'bg-bg', i < 3 ? 'lg:col-span-2' : 'lg:col-span-3')}>
            <div className="flex items-center gap-4">
              <RoleBadge role={key} className="size-16" />
              <h3 className="text-2xl font-bold leading-normal text-text">{t(`marketing.roles.${key}.title`)}</h3>
            </div>
            <ul className="mt-5 space-y-3 text-base text-text-2">
              {['p1', 'p2', 'p3'].map((p) => (
                <li key={p} className="flex gap-3">
                  <span aria-hidden="true" className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft">
                    <Check className="size-4 text-brand-soft-fg" />
                  </span>
                  <span>{t(`marketing.roles.${key}.${p}`)}</span>
                </li>
              ))}
            </ul>
          </GroupItem>
        ))}
      </Group>
    </Section>
  );
}
