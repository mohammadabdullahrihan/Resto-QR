import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SkeletonList } from './Skeleton.jsx';
import { cx } from './cx.js';

/**
 * Admin table (03 §7.14): sticky header, zebra rows, 48px rows, sortable headers with aria-sort,
 * horizontal scroll on narrow screens with a sticky first column, and loading/empty states.
 * columns: [{ key, header, render?(row), sortable?, align?: 'right' }]
 */
export default function DataTable({ columns, rows, rowKey = (r) => r.id, sort, onSort, loading = false, empty, onRowClick, caption }) {
  const { t } = useTranslation();
  if (loading) return <SkeletonList rows={5} rowClassName="h-12" />;
  if (!rows.length) return empty ?? null;

  return (
    <div className="overflow-x-auto rounded-lg border border-border">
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
                  className={cx('sticky top-0 h-12 whitespace-nowrap bg-surface-2 px-4 font-medium text-text-2', c.align === 'right' && 'text-right', i === 0 && 'left-0 z-header')}
                >
                  {c.sortable ? (
                    <button
                      type="button"
                      className="inline-flex min-h-11 items-center gap-1 font-medium"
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
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cx('h-12 odd:bg-surface even:bg-surface-2 hover:bg-surface-2', onRowClick && 'cursor-pointer')}
            >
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
