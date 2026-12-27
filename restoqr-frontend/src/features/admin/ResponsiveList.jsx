import { useSyncExternalStore } from 'react';
import { DataTable } from '../../components/ui/index.js';
import { AnimatedList, ListItem } from '../../components/staff/AnimatedList.jsx';
import FadeIn from '../../components/staff/FadeIn.jsx';
import SoftCard from '../../components/staff/SoftCard.jsx';
import { RowsSkeleton } from '../../components/staff/Skeletons.jsx';

// Admin lists (03 §7.14): a real table from `md` (768 px) up, stacked cards below it. On a 390 px phone the
// last "actions" column of a table sits off-screen, so each row becomes a card with its buttons underneath.
const QUERY = '(min-width: 48rem)';
const media = () => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(QUERY) : null);

function subscribe(onChange) {
  const m = media();
  m?.addEventListener?.('change', onChange);
  return () => m?.removeEventListener?.('change', onChange);
}

/** True from the `md` breakpoint up. Where matchMedia is missing (tests, old engines) the table is shown. */
const useIsWide = () => useSyncExternalStore(subscribe, () => media()?.matches ?? true, () => true);

// Props for every action Button inside a card: 48 px high (the `lg` size), growing to share the row.
const STACKED_BUTTON = { size: 'lg', className: 'min-w-0 grow' };

/**
 * One list, two layouts.
 * - `columns`: DataTable columns WITHOUT the actions column.
 * - `card(row)`: the top of a phone card (name, section, seats, status ...).
 * - `actions(row, buttonProps)`: the row's buttons; spread `buttonProps` on each `Button` so they are
 *   full-size touch targets on a phone (it is `{}` in the table).
 * - `actionsHeader`: the table's last column header. Loading, empty and `rowKey` behave as in DataTable.
 * - `cardsOnly`: lists whose rows carry too much for a table next to the admin sidebar (Staff) stay cards on every width,
 *   two to a row from `md` up.
 */
export default function ResponsiveList({ columns, rows, rowKey = (r) => r.id, loading = false, empty, caption, card, actions, actionsHeader, cardsOnly = false }) {
  const wide = useIsWide();

  // Loading as cards (phones, and the lists that are cards on every width): card-shaped rows, not table bars.
  if (loading && (cardsOnly || !wide)) return <RowsSkeleton rows={4} lead={false} />;

  if ((wide && !cardsOnly) || loading || !rows.length) {
    const all = [
      ...columns,
      { key: 'actions', header: actionsHeader, render: (row) => <div className="flex gap-2 whitespace-nowrap py-1">{actions(row, {})}</div> },
    ];
    const table = <DataTable caption={caption} columns={all} rows={rows} rowKey={rowKey} loading={loading} empty={empty} />;
    // A table with data fades in once (dense rows stay calm and flat); the skeleton and the empty state appear as they are.
    return loading || !rows.length ? table : <FadeIn>{table}</FadeIn>;
  }

  return (
    <AnimatedList aria-label={caption} className={cardsOnly ? 'grid gap-4 md:grid-cols-2' : 'space-y-4'}>
      {rows.map((row, i) => (
        <ListItem key={rowKey(row)} index={i}>
          <SoftCard lift className="h-full" innerClassName="min-w-0 space-y-3 break-words p-4">
            {card(row)}
            <div className="flex flex-wrap gap-2">{actions(row, STACKED_BUTTON)}</div>
          </SoftCard>
        </ListItem>
      ))}
    </AnimatedList>
  );
}
