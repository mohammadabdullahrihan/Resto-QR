import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Armchair, Banknote, Eye, LayoutGrid, QrCode, Receipt, ScrollText, Settings2, ShieldCheck, Store, Undo2, UserCog, Utensils } from 'lucide-react';
import PageHeader from '../../../components/PageHeader.jsx';
import { AUDIT_ACTIONS } from '../../../lib/enums.js';
import { formatDateTime, formatDay, formatWhen } from '../../../lib/format.js';
import { Avatar, Badge, Button, EmptyState, Illustration, Input, Money, Select, Sheet } from '../../../components/ui/index.js';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { IconBadge } from '../tiles.jsx';
import { itemsOf, useAudit, useUserDirectory } from './api.js';
import { rangeProblem } from './helpers.js';
import { humanize, kindOf, rowsOf } from './auditFormat.js';
import { LoadMore, QueryError } from './parts.jsx';
import ResponsiveList from '../ResponsiveList.jsx';

const EMPTY_FILTERS = { action: '', actorId: '', from: '', to: '' };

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

/** The label of a field in the reader's language; an unknown one falls back to its name in plain words. */
const fieldLabel = (t, key) => t(`ops.audit.fields.${key}`, { defaultValue: humanize(key) });

/**
 * The record the entry is about, in words (order number and day, table, how it was paid, and for a refund the amount, reason, note, who asked and who decided).
 * The server looks it up when the page is read, so it is shown for old entries too and is absent when the record no longer exists.
 */
function Context({ context }) {
  const { t } = useTranslation();
  if (!context) return null;
  const c = context;
  const r = c.refund;
  const rows = [
    c.orderNo != null && ['order', t('ops.audit.context.orderValue', { no: c.orderNo })],
    c.orderDate && ['date', formatDay(c.orderDate)],
    c.tableLabel && ['table', c.tableLabel],
    c.method && ['method', t(`ops.audit.values.${c.method}`, { defaultValue: c.method })],
    c.paymentAmount != null && ['paid', (<Money key="p" paisa={c.paymentAmount} />)],
    r && ['refundAmount', (<Money key="ra" paisa={r.amount} />)],
    r && ['reason', t(`ops.audit.values.${r.reasonCode}`, { defaultValue: r.reasonCode })],
    r?.note && ['note', r.note],
    r && ['status', t(`ops.audit.context.refundStatus.${r.status}`, { defaultValue: r.status })],
    r?.requestedBy && ['requestedBy', r.requestedBy],
    r?.decidedBy && ['decidedBy', r.decidedBy],
  ].filter(Boolean);
  if (rows.length === 0) return null;
  return (
    <section className="mb-5" data-testid="audit-context">
      <h3 className="mb-2 text-base font-medium">{t('ops.audit.context.title')}</h3>
      <dl className="divide-y divide-border-soft rounded-2xl bg-surface-2">
        {rows.map(([key, value]) => (
          <div key={key} className="grid gap-1 px-3 py-2 sm:grid-cols-[10rem_1fr] sm:items-baseline sm:gap-4">
            <dt className="text-sm text-text-2">{t(`ops.audit.context.${key}`)}</dt>
            <dd className="text-base font-medium text-text">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** One value in words: money as taka, yes/no, a date, a known word (status, reason, method) translated, a list as its lines. */
function Value({ k, value }) {
  const { t } = useTranslation();
  const kind = kindOf(k, value);
  if (kind === 'empty') return <span className="text-text-3">{'\u2014'}</span>;
  if (kind === 'money') return <Money paisa={value} />;
  if (kind === 'bool') return <>{value ? t('ops.audit.yes') : t('ops.audit.no')}</>;
  if (kind === 'date') return <>{formatDateTime(value?.$date ?? value)}</>;
  if (kind === 'list') {
    if (value.length === 0) return <span className="text-text-3">{'\u2014'}</span>;
    const line = (x) =>
      x && typeof x === 'object' ? [x.name ?? x.nameBn ?? x.itemName, x.qty != null ? `\u00d7 ${x.qty}` : null].filter(Boolean).join(' ') || t('ops.audit.item') : String(x);
    return (
      <ul className="space-y-0.5">
        {value.map((x, i) => (
          // The snapshot is a fixed list: it never reorders.
          <li key={i}>{line(x)}</li>
        ))}
      </ul>
    );
  }
  if (kind === 'object') return <>{t('ops.audit.several')}</>;
  return <>{t(`ops.audit.values.${value}`, { defaultValue: String(value) })}</>;
}

/** One-line description of what changed: the amount for money rows, else the names of the fields touched. */
export function Summary({ row }) {
  const { t } = useTranslation();
  const data = row.after ?? row.before;
  if (!data || typeof data !== 'object') return <span className="text-text-3">{'\u2014'}</span>;
  if (typeof data.amount === 'number' && data.amount >= 0) return <Money paisa={data.amount} />;
  const names = rowsOf(row.before, row.after).map((r) => fieldLabel(t, r.key));
  return <span className="text-text-2">{names.length ? names.slice(0, 4).join('، ') : t('ops.audit.noChanges')}</span>;
}

function Details({ row, onClose }) {
  const { t } = useTranslation();
  const rows = rowsOf(row.before, row.after);
  return (
    <Sheet
      open
      exit
      variant="dialog"
      onClose={onClose}
      title={t(`ops.audit.actions.${row.action}`, { defaultValue: row.action })}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t('common.close')}
        </Button>
      }
    >
      <p className="mb-4 text-sm text-text-2">
        <span className="block font-medium text-text">{formatWhen(row.createdAt)}</span>
        {row.actorName ?? t('ops.audit.system')}
        {row.actorRole ? ` (${t(`roles.${row.actorRole}`)})` : ''}
      </p>
      <Context context={row.context} />
      <h3 className="mb-2 text-base font-medium">{t('ops.audit.whatChanged')}</h3>
      {rows.length === 0 ? (
        <p className="text-text-2">{t('ops.audit.noChanges')}</p>
      ) : (
        <dl className="divide-y divide-border-soft rounded-2xl border border-border-soft">
          {rows.map((r) => (
            <div key={r.key} className="grid gap-1 p-3 sm:grid-cols-[10rem_1fr] sm:gap-4">
              <dt className="text-sm text-text-2">{fieldLabel(t, r.key)}</dt>
              <dd className="min-w-0 break-words text-base text-text">
                {r.hasBefore && r.hasAfter ? (
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-text-2">
                      <Value k={r.key} value={r.before} />
                    </span>
                    <span aria-label={t('ops.audit.becomes')}>{'\u2192'}</span>
                    <span className="font-medium">
                      <Value k={r.key} value={r.after} />
                    </span>
                  </span>
                ) : (
                  <Value k={r.key} value={r.hasAfter ? r.after : r.before} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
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
