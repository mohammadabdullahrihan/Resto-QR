import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Armchair, Banknote, Eye, LayoutGrid, QrCode, Receipt, ScrollText, Settings2, ShieldCheck, Store, Undo2, UserCog, Utensils } from 'lucide-react';
import PageHeader from '../../../components/PageHeader.jsx';
import { AUDIT_ACTIONS } from '../../../lib/enums.js';
import { formatDateTime } from '../../../lib/format.js';
import { Avatar, Badge, Button, EmptyState, Illustration, Input, Money, Select, Sheet } from '../../../components/ui/index.js';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { IconBadge } from '../tiles.jsx';
import { itemsOf, useAudit, useUserDirectory } from './api.js';
import { rangeProblem } from './helpers.js';
import { LoadMore, QueryError } from './parts.jsx';
import ResponsiveList from '../ResponsiveList.jsx';

const EMPTY_FILTERS = { action: '', actorId: '', from: '', to: '' };
const json = (v) => JSON.stringify(v, null, 2);

// Colour only where it matters: risky changes in red, money in amber, routine edits in grey (the label always says it too).
const RISKY = new Set(['refund.deny', 'order.reject', 'order.cancel', 'session.close_unpaid', 'auth.pin_locked']);
const MONEY_AREAS = new Set(['refund', 'payment']);
const actionTone = (action) => (RISKY.has(action) ? 'danger' : MONEY_AREAS.has(action.split('.')[0]) ? 'warning' : 'neutral');

// One icon per area of the app, so a long log can be scanned by shape as well as by word.
const AREA_ICON = {
  restaurant: Store,
  user: UserCog,
  'menu.item': Utensils,
  'menu.category': LayoutGrid,
  table: QrCode,
  order: Receipt,
  payment: Banknote,
  refund: Undo2,
  settings: Settings2,
  auth: ShieldCheck,
  session: Armchair,
};
const actionIcon = (action) => AREA_ICON[action.split('.').slice(0, 2).join('.')] ?? AREA_ICON[action.split('.')[0]] ?? ScrollText;

export function ActionBadge({ action }) {
  const { t } = useTranslation();
  return (
    <Badge tone={actionTone(action)} icon={actionIcon(action)}>
      {t(`ops.audit.actions.${action}`, { defaultValue: action })}
    </Badge>
  );
}

/** Who did it: avatar + "Name (Role)", or "System". */
export function Actor({ row }) {
  const { t } = useTranslation();
  const name = row.actorName ?? t('ops.audit.system');
  return (
    <span className="flex items-center gap-2 py-1">
      <Avatar name={name} size="sm" tone={row.actorName ? undefined : 'neutral'} />
      <span>{row.actorName ? `${row.actorName} (${t(`roles.${row.actorRole}`)})` : name}</span>
    </span>
  );
}

/** One-line description of what changed: the amount for money rows, else the names of the fields touched. */
export function Summary({ row }) {
  const { t } = useTranslation();
  const data = row.after ?? row.before;
  if (!data || typeof data !== 'object') return <span className="text-text-3">{'\u2014'}</span>;
  if (typeof data.amount === 'number' && data.amount >= 0) return <Money paisa={data.amount} />;
  const keys = Object.keys(data);
  return <span className="text-text-2">{keys.length ? keys.slice(0, 4).join(', ') : t('ops.audit.noChanges')}</span>;
}

function Details({ row, onClose }) {
  const { t } = useTranslation();
  const block = (title, value) => (
    <section className="mb-4">
      <h3 className="mb-1 text-base font-medium">{title}</h3>
      {value == null ? (
        <p className="text-text-2">{t('ops.audit.none')}</p>
      ) : (
        <pre dir="ltr" tabIndex={0} role="region" aria-label={t('ops.audit.jsonLabel', { title })} className="overflow-x-auto rounded-md bg-surface-2 p-3 text-caption text-text">
          {json(value)}
        </pre>
      )}
    </section>
  );
  return (
    <Sheet
      open
      exit
      onClose={onClose}
      title={t(`ops.audit.actions.${row.action}`, { defaultValue: row.action })}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t('common.close')}
        </Button>
      }
    >
      <p className="mb-4 text-sm text-text-2">
        {formatDateTime(row.createdAt)} · {row.actorName ?? t('ops.audit.system')}
        {row.actorRole ? ` (${t(`roles.${row.actorRole}`)})` : ''}
        {row.ip ? ` · ${row.ip}` : ''}
      </p>
      {block(t('ops.audit.before'), row.before)}
      {block(t('ops.audit.after'), row.after)}
    </Sheet>
  );
}

export default function AuditPage() {
  const { t } = useTranslation();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [open, setOpen] = useState(null);

  const dated = filters.from || filters.to;
  const problem = dated ? rangeProblem({ from: filters.from || filters.to, to: filters.to || filters.from }) : null;
  const query = useAudit(filters, !problem);
  const directory = useUserDirectory();
  const rows = itemsOf(query);
  const set = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const filtered = Object.values(filters).some(Boolean);

  const columns = [
    { key: 'createdAt', header: t('ops.audit.col.time'), render: (r) => <span className="whitespace-nowrap tabular-nums">{formatDateTime(r.createdAt)}</span> },
    { key: 'actor', header: t('ops.audit.col.actor'), render: (r) => <Actor row={r} /> },
    { key: 'action', header: t('ops.audit.col.action'), render: (r) => <ActionBadge action={r.action} /> },
    { key: 'entity', header: t('ops.audit.col.entity'), render: (r) => (r.entity ? t(`ops.audit.entities.${r.entity}`, { defaultValue: r.entity }) : '\u2014') },
    { key: 'summary', header: t('ops.audit.col.summary'), render: (r) => <Summary row={r} /> },
  ];

  const viewLabel = (r) => t('ops.audit.viewLabel', { action: t(`ops.audit.actions.${r.action}`, { defaultValue: r.action }), time: formatDateTime(r.createdAt) });
  const rowActions = (r, btn) => (
    <Button {...btn} variant="secondary" aria-label={viewLabel(r)} onClick={() => setOpen(r)}>
      <Eye aria-hidden="true" className="size-4" />
      {t('ops.audit.view')}
    </Button>
  );

  // A phone gets a timeline-style card: the action's icon tile, what happened and to what, who did it and when.
  const logCard = (r) => (
    <div className="flex items-start gap-3">
      <IconBadge icon={actionIcon(r.action)} tone={actionTone(r.action) === 'neutral' ? 'brand' : actionTone(r.action)} size="sm" />
      <div className="min-w-0 flex-1 space-y-2">
        <p className="flex flex-wrap items-center gap-2">
          <ActionBadge action={r.action} />
          {r.entity && <span className="text-sm text-text-2">{t(`ops.audit.entities.${r.entity}`, { defaultValue: r.entity })}</span>}
        </p>
        <p className="text-sm">
          <Summary row={r} />
        </p>
        <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-border-soft pt-2">
          <Actor row={r} />
          <span className="text-caption tabular-nums text-text-2">{formatDateTime(r.createdAt)}</span>
        </div>
      </div>
    </div>
  );

  return (
    <section>
      <PageHeader title={t('ops.audit.title')} subtitle={t('ops.audit.subtitle')} />

      <SoftCard className="mb-4">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()} aria-label={t('ops.audit.filters')}>
          <Select label={t('ops.audit.filter.action')} value={filters.action} onChange={set('action')}>
            <option value="">{t('ops.audit.filter.all')}</option>
            {AUDIT_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {t(`ops.audit.actions.${a}`)}
              </option>
            ))}
          </Select>
          <Select label={t('ops.audit.filter.actor')} value={filters.actorId} onChange={set('actorId')}>
            <option value="">{t('ops.audit.filter.everyone')}</option>
            {(directory.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} · {t(`roles.${u.role}`)}
              </option>
            ))}
          </Select>
          <Input type="date" label={t('ops.audit.filter.from')} value={filters.from} onChange={set('from')} />
          <Input
            type="date"
            label={t('ops.audit.filter.to')}
            value={filters.to}
            onChange={set('to')}
            error={problem && problem !== 'incomplete' ? t(`ops.reports.problem.${problem}`) : undefined}
          />
          {filtered && (
            <div className="sm:col-span-2 lg:col-span-4">
              <Button variant="secondary" onClick={() => setFilters(EMPTY_FILTERS)}>
                {t('ops.audit.filter.clear')}
              </Button>
            </div>
          )}
        </form>
      </SoftCard>

      {query.isError && <QueryError className="mb-4" error={query.error} onRetry={() => query.refetch()} />}

      {!query.isError || rows.length > 0 ? (
        <ResponsiveList
          caption={t('ops.audit.title')}
          columns={columns}
          actionsHeader={t('ops.audit.col.details')}
          actions={rowActions}
          card={logCard}
          rows={rows}
          loading={query.isPending && !problem}
          empty={<EmptyState illustration={<Illustration name="search" />} boxed title={filtered ? t('ops.audit.emptyFiltered') : t('ops.audit.empty')} />}
        />
      ) : null}
      <LoadMore query={query} />

      {open && <Details row={open} onClose={() => setOpen(null)} />}
    </section>
  );
}
