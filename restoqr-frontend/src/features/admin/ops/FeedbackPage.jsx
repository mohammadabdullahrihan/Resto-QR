import { useTranslation } from 'react-i18next';
import PageHeader from '../../../components/PageHeader.jsx';
import Stars from '../../../components/Stars.jsx';
import { formatDateTime } from '../../../lib/format.js';
import { EmptyState, Illustration, Skeleton } from '../../../components/ui/index.js';
import { AnimatedList, ListItem } from '../../../components/staff/AnimatedList.jsx';
import FadeIn from '../../../components/staff/FadeIn.jsx';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { RowsSkeleton } from '../../../components/staff/Skeletons.jsx';
import { itemsOf, useFeedback, useFeedbackSummary } from './api.js';
import { LoadMore, QueryError } from './parts.jsx';

const STARS = [5, 4, 3, 2, 1];

/**
 * The average and the five bars. One SVG per bar (`width` is an attribute, not a style), scaled to the largest count so the
 * most common rating is always a full bar. The same numbers are in the text beside each bar, which is what a screen reader gets.
 */
function Distribution({ summary }) {
  const { t } = useTranslation();
  const top = Math.max(1, ...STARS.map((s) => summary.stars[s]));
  return (
    <ul className="space-y-2">
      {STARS.map((s) => (
        <li key={s} className="flex items-center gap-3 text-sm">
          <span className="w-16 shrink-0 text-text-2">{t('ops.feedback.starsCount', { count: s })}</span>
          <svg aria-hidden="true" focusable="false" viewBox="0 0 100 8" className="h-2 min-w-0 flex-1" preserveAspectRatio="none">
            <rect width="100" height="8" rx="4" className="fill-surface-2" />
            {summary.stars[s] > 0 && <rect width={Math.max(6, (summary.stars[s] / top) * 100)} height="8" rx="4" className="fill-warning" />}
          </svg>
          <span className="w-8 shrink-0 text-end tabular-nums text-text">{summary.stars[s]}</span>
        </li>
      ))}
    </ul>
  );
}

function Summary({ query }) {
  const { t } = useTranslation();
  if (query.isPending) return <Skeleton className="h-44 w-full" />;
  if (query.isError || query.data.count === 0) return null;
  const { average, count } = query.data;
  return (
    <FadeIn>
      <SoftCard elevate="lg" innerClassName="grid gap-6 p-5 md:grid-cols-[auto_1fr] md:items-center md:p-6">
        <div className="text-center md:px-6">
          <p className="type-display tabular-nums text-text">{average.toFixed(1)}</p>
          <Stars value={average} label={t('ops.feedback.averageLabel', { value: average.toFixed(1) })} className="mt-1" size="size-6" />
          <p className="mt-2 text-sm text-text-2">{t('ops.feedback.total', { count })}</p>
        </div>
        <Distribution summary={query.data} />
      </SoftCard>
    </FadeIn>
  );
}

function Row({ item }) {
  const { t } = useTranslation();
  return (
    <ListItem>
      <SoftCard innerClassName="space-y-2 p-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Stars value={item.rating} label={t('ops.feedback.ratingLabel', { value: item.rating })} />
          <p className="text-sm text-text-2">{formatDateTime(item.createdAt)}</p>
        </div>
        {item.comment ? <p className="whitespace-pre-line break-words text-text">{item.comment}</p> : <p className="text-text-3">{t('ops.feedback.noComment')}</p>}
        <p className="type-meta">{t('ops.feedback.where', { order: item.orderNo, table: item.tableLabel ?? '—' })}</p>
      </SoftCard>
    </ListItem>
  );
}

/** Guests' ratings of their orders (D94): the numbers on top, the words below, newest first. Owner and manager. */
export default function FeedbackPage() {
  const { t } = useTranslation();
  const summary = useFeedbackSummary();
  const list = useFeedback();
  const rows = itemsOf(list);

  return (
    <section className="space-y-6">
      <PageHeader title={t('ops.feedback.title')} subtitle={t('ops.feedback.subtitle')} />
      <Summary query={summary} />
      {list.isError && <QueryError error={list.error} onRetry={() => list.refetch()} />}
      {list.isPending ? (
        <RowsSkeleton rows={3} lead={false} />
      ) : rows.length === 0 ? (
        !list.isError && <EmptyState illustration={<Illustration name="receipt" />} boxed title={t('ops.feedback.empty')} body={t('ops.feedback.emptyHint')} />
      ) : (
        <AnimatedList className="space-y-3">
          {rows.map((r) => (
            <Row key={r.id} item={r} />
          ))}
        </AnimatedList>
      )}
      <LoadMore query={list} />
    </section>
  );
}
