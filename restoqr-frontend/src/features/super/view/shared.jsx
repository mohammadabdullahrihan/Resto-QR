import { Chip, ChipRow, EmptyState, Illustration } from '../../../components/ui/index.js';
import { KpiSkeleton, PhotoCardsSkeleton, RowsSkeleton } from '../../../components/staff/Skeletons.jsx';
import { QueryError } from '../../admin/ops/parts.jsx';

// The placeholder has the shape of what will arrive: figures, dish photos, table cards or plain rows (staff, refunds, audit).
const SKELETONS = {
  kpi: ({ rows }) => <KpiSkeleton count={rows} className="lg:grid-cols-4" />,
  photos: ({ rows }) => <PhotoCardsSkeleton count={rows} className="lg:grid-cols-3" />,
  rows: ({ rows }) => <RowsSkeleton rows={rows} lead={false} />,
};

/** One read's three states: a skeleton while it loads, the error card with a retry, then `children(data)`. `shape`: kpi | photos | rows. */
export function Pane({ query, children, rows = 3, shape = 'rows' }) {
  if (query.isPending) return SKELETONS[shape]({ rows });
  if (query.isError) return <QueryError error={query.error} onRetry={() => query.refetch()} />;
  return children(query.data);
}

/** A friendly empty card. */
export function Nothing({ art = 'table', title, body }) {
  return <EmptyState illustration={<Illustration name={art} />} boxed title={title} body={body} />;
}

/** A row of filter chips: `options` = [[value, label, count?]]. */
export function Filters({ label, value, onChange, options }) {
  return (
    <ChipRow label={label} className="mb-4">
      {options.map(([v, text, count]) => (
        <Chip key={v} active={value === v} count={count} onClick={() => onChange(v)}>
          {text}
        </Chip>
      ))}
    </ChipRow>
  );
}
