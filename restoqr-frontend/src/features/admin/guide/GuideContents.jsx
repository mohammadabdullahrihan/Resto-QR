import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import { cx } from '../../../components/ui/index.js';

/** The id of the topic being read: the last one whose top edge has passed the line where a #topic link lands, under the sticky header. Checked on scroll, once per frame. */
export function useActiveSection(ids) {
  const [active, setActive] = useState(ids[0] ?? null);
  const key = ids.join('|');
  useEffect(() => {
    const list = key ? key.split('|') : [];
    let frame = 0;
    const measure = () => {
      frame = 0;
      // The line is where a #topic link lands: the page's scroll padding under the sticky header plus the section's own scroll margin (a few px of slack).
      const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      let current = list[0] ?? null;
      for (const id of list) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= pad + (parseFloat(getComputedStyle(el).scrollMarginTop) || 0) + 8) current = id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    onScroll(); // the first reading, a frame after mount (the page may already be scrolled to a #topic)
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [key]);
  return active;
}

/**
 * The contents list: a sticky rail from 1280 px up, and on narrower screens one button that opens and closes the same list. One <nav>, so there is
 * a single landmark. The topic being read is marked by a bar and a bolder weight (and `aria-current`), not by colour alone. Targets are 44 px.
 */
export default function GuideContents({ sections }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const active = useActiveSection(sections.map((s) => `guide-${s.id}`));
  return (
    <nav aria-label={t('guide.page.contents')} className="no-scrollbar xl:sticky xl:top-sidebar xl:max-h-rail xl:w-sidebar xl:shrink-0 xl:overflow-y-auto">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="guide-contents-list"
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-border-soft bg-surface px-4 text-base font-medium text-text transition-ui hover:bg-surface-2 xl:hidden"
      >
        {t(open ? 'guide.page.contentsHide' : 'guide.page.contentsShow')}
        <ChevronDown aria-hidden="true" className={cx('size-5 text-text-2 transition-ui', open && 'rotate-180')} />
      </button>
      <p className="mb-2 hidden px-3 type-heading text-text xl:block">{t('guide.page.contents')}</p>
      <ol id="guide-contents-list" className={cx('mt-2 grid gap-0.5 sm:grid-cols-2 xl:mt-0 xl:block', !open && 'hidden xl:block')}>
        {sections.map((s, i) => {
          const id = `guide-${s.id}`;
          const current = active === id;
          return (
            <li key={s.id}>
              <a
                href={`#${id}`}
                aria-current={current ? 'location' : undefined}
                onClick={() => setOpen(false)}
                className={cx(
                  'flex min-h-11 items-center gap-3 rounded-lg border-l-4 px-3 text-base transition-ui hover:bg-brand-soft hover:text-brand-soft-fg',
                  current ? 'border-primary bg-surface font-bold text-text' : 'border-transparent text-text-2',
                )}
              >
                <span aria-hidden="true" className="w-5 shrink-0 text-sm tabular-nums text-text-3">
                  {i + 1}
                </span>
                <span>{s.title}</span>
                {current && <span className="sr-only">{t('guide.page.current')}</span>}
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
