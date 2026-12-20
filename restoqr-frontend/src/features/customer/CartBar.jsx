import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Money } from '../../components/ui/index.js';
import { BagIcon, ChevronIcon } from './icons.jsx';
import { estimate, resolveLine } from './util.js';

/**
 * The floating cart pill: item count, estimated total and the way to the cart. The whole bar is the link (one big target).
 * Its own chunk: it only exists once something is in the cart, so it stays out of the first load.
 */
export default function CartBar({ to, lines, byId, restaurant, itemCount }) {
  const { t } = useTranslation();
  const totals = useMemo(() => estimate(lines.map((l) => resolveLine(l, byId)), restaurant), [lines, byId, restaurant]);
  return (
    <Link
      to={to}
      className="pointer-events-auto flex min-h-14 w-full items-center gap-3 rounded-2xl bg-gradient-brand py-2 pl-3 pr-4 text-primary-text shadow-glow transition-ui hover:bg-gradient-brand-hover active:translate-y-px"
    >
      <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-text/15">
        <BagIcon className="size-6" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm">{t('customer.menu.itemCount', { count: itemCount })}</span>
        {totals && <Money paisa={totals.total} className="text-lg font-bold" />}
      </span>
      <span className="flex items-center gap-1 text-base font-bold">
        {t('customer.menu.viewCart')}
        <ChevronIcon className="size-5" />
      </span>
    </Link>
  );
}
