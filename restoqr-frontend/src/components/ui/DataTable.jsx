import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import EmptyState from './EmptyState.jsx';
import { SkeletonList } from './Skeleton.jsx';
import { cx } from './cx.js';

/**
 * Admin table (03 §7.14): rows split by 1px rules (no zebra), a tinted header band, a warm hover, 48px rows, sortable headers with aria-sort, horizontal scroll on narrow
 * screens with a sticky first column, and loading/empty states. The wrapper scrolls sideways (overflow-x), which
 * makes it the sticky container, so a sticky header would never stick to the page: there is none. For row
 * actions put a button in a column's `render` (rows themselves are not interactive).
 * columns: [{ key, header, render?(row), sortable?, align?: 'right' }]
 */
export default function DataTable({ columns, rows, rowKey = (r) => r.id, sort, onSort, loading = false, empty, caption }) {
  const { t } = useTranslation();
  if (loading) return <SkeletonList rows={5} rowClassName="h-12" />;
  if (!rows.length) return empty ?? <EmptyState title={t('common.noResults')} />;

  return (
    <div className="surface-flat overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((c, i) => {
              const active = sort?.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={c.sortable ? (active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none') : undefined}
                  className={cx('h-12 whitespace-nowrap border-b border-border-soft bg-surface-2 px-4 font-medium text-text', c.align === 'right' && 'text-right', i === 0 && 'sticky left-0 z-header')}
                >
                  {c.sortable ? (
                    <button
                      type="button"
                      className="inline-flex min-h-11 staff:min-h-12 items-center gap-1 font-medium"
                      aria-label={`${c.header}, ${active ? (sort.dir === 'asc' ? t('common.sortDescending') : t('common.sortAscending')) : t('common.sortAscending')}`}
                      onClick={() => onSort?.({ key: c.key, dir: active && sort.dir === 'asc' ? 'desc' : 'asc' })}
                    >
                      {c.header}
                      {active && (sort.dir === 'asc' ? <ArrowUp aria-hidden="true" className="size-4" /> : <ArrowDown aria-hidden="true" className="size-4" />)}
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="h-12 border-t border-border-soft bg-surface transition-ui hover:bg-brand-soft">
              {columns.map((c, i) => (
                <td key={c.key} className={cx('px-4 text-text', c.align === 'right' && 'text-right tabular-nums', i === 0 && 'sticky left-0 bg-inherit font-medium')}>
                  {c.render ? c.render(row) : row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
