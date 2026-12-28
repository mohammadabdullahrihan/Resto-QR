import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Mail, Phone } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import { AnimatedList, ListItem } from '../../components/staff/AnimatedList.jsx';
import SoftCard from '../../components/staff/SoftCard.jsx';
import { Avatar, Badge, Banner, Button, buttonClass, EmptyState, Illustration, LoadingStatus, Sheet, Skeleton, TabPanel, Tabs, toast, WhatsAppIcon } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';
import { formatDateTime } from '../../lib/format.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useNow } from '../../lib/useNow.js';
import { useInquiries, useInquiryCounts, useSetInquiryStatus } from './api.js';
import { agoLabel, firstLine, telHref, whatsappHref } from './inquiryLinks.js';
import SuperNav from './SuperNav.jsx';

const TABS = ['new', 'read', 'handled', 'all'];
const TONE = { new: 'brand', read: 'neutral', handled: 'success' };

function StatusBadge({ status }) {
  const { t } = useTranslation();
  return (
    <Badge tone={TONE[status] ?? 'neutral'} dot className="px-3 py-1 text-sm">
      {t(`super.inquiries.status.${status}`, { defaultValue: status })}
    </Badge>
  );
}

/** A quiet label on a lead that came from the site chat (D79); contact-form messages carry none. */
function SourceBadge({ source }) {
  const { t } = useTranslation();
  if (source !== 'chat') return null;
  return (
    <Badge tone="neutral" className="px-3 py-1 text-sm">
      {t('super.inquiries.source.chat')}
    </Badge>
  );
}

// S4: the contact-form inbox (D43). Opening a new message marks it read; every text is shown as plain text, never as HTML.
export default function InquiriesPage() {
  const { t } = useTranslation();
  const now = useNow(60_000);
  const online = useOnline();
  const [tab, setTab] = useState('new');
  const counts = useInquiryCounts();
  const query = useInquiries(tab === 'all' ? undefined : tab);
  const setStatus = useSetInquiryStatus();
  const [open, setOpen] = useState(null); // a snapshot of the opened inquiry: it stays while the list refetches without it
  const autoRead = useRef(new Set()); // ids already sent for "mark read" on opening: one PATCH per message

  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  const count = (key) => (key === 'all' ? (counts.data ? counts.data.new + counts.data.read + counts.data.handled : undefined) : counts.data?.[key]);

  const tabs = TABS.map((id) => ({
    id,
    label: (
      <>
        {t(`super.inquiries.tab.${id}`)}
        {count(id) !== undefined && <span className="rounded-full bg-surface-2 px-2 text-caption tabular-nums text-text-2">{count(id)}</span>}
      </>
    ),
  }));

  function change(inquiry, status) {
    setStatus.mutate(
      { id: inquiry.id, status },
      {
        onSuccess: (res) => setOpen((cur) => (cur?.id === inquiry.id ? { ...cur, ...(res?.inquiry ?? { status }) } : cur)),
        onError: (err) => toast.error(errorMessage(t, err)),
      },
    );
  }

  function show(inquiry) {
    setOpen(inquiry);
    if (inquiry.status === 'new' && !autoRead.current.has(inquiry.id)) {
      autoRead.current.add(inquiry.id);
      change(inquiry, 'read');
    }
  }

  return (
    <section className="mx-auto max-w-5xl">
      <SuperNav />
      <PageHeader title={t('super.inquiries.title')} subtitle={t('super.inquiries.subtitle')} />

      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('offline.needsInternet')}
        </Banner>
      )}

      <Tabs tabs={tabs} value={tab} onChange={setTab} label={t('super.inquiries.tabsLabel')} className="mb-4" />

      <TabPanel id={tab}>
        {query.isError && rows.length === 0 ? (
          <SoftCard role="alert" innerClassName="space-y-3 p-6 text-center">
            <p className="text-lg font-medium">{t('super.inquiries.errorTitle')}</p>
            <p className="text-text-2">{errorMessage(t, query.error)}</p>
            <Button onClick={() => query.refetch()}>{t('common.retry')}</Button>
          </SoftCard>
        ) : query.isPending ? (
          <LoadingStatus className="space-y-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-24 w-full rounded-3xl" />
            ))}
          </LoadingStatus>
        ) : (
          <>
            {query.isError && (
              <Banner
                tone="warning"
                className="mb-4"
                action={
                  <Button variant="secondary" onClick={() => query.refetch()}>
                    {t('common.retry')}
                  </Button>
                }
              >
                {t('super.inquiries.stale')}
              </Banner>
            )}
            {rows.length === 0 ? (
              <EmptyState boxed illustration={<Illustration name="bell" />} title={t('super.inquiries.empty')} body={t('super.inquiries.emptyBody')} />
            ) : (
              <AnimatedList aria-label={t('super.inquiries.listLabel')} className="space-y-4">
                {rows.map((r, i) => (
                  <ListItem key={r.id} index={i}>
                    <SoftCard bare>
                      <div className="rounded-2xl bg-surface">
                        <button
                          type="button"
                          onClick={() => show(r)}
                          aria-label={t('super.inquiries.open', { name: r.name })}
                          className="flex min-h-16 w-full items-start gap-3 rounded-t-2xl p-4 text-left transition-ui hover:bg-surface-2"
                        >
                          <span aria-hidden="true" className="relative shrink-0">
                            <Avatar name={r.name} size="lg" />
                            {r.status === 'new' && <span className="absolute -right-0.5 -top-0.5 size-3 rounded-full bg-primary ring-2 ring-surface" />}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-1">
                            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span className={r.status === 'new' ? 'type-heading text-text' : 'type-subheading text-text'}>{r.name}</span>
                              <span className="ml-auto text-sm text-text-2">{agoLabel(t, r.createdAt, now)}</span>
                            </span>
                            <span className="flex items-center gap-2 text-base tabular-nums text-text-2">
                              <Phone aria-hidden="true" className="size-4 shrink-0 text-text-3" />
                              <span dir="ltr">{r.phone}</span>
                            </span>
                            {r.restaurantName && (
                              <span className="flex items-center gap-2 text-sm font-medium text-text">
                                <Building2 aria-hidden="true" className="size-4 shrink-0 text-text-3" />
                                {r.restaurantName}
                              </span>
                            )}
                            <span className="block truncate text-base text-text-2">{firstLine(r.message)}</span>
                            <span className="mt-1 flex flex-wrap items-center gap-2">
                              <StatusBadge status={r.status} />
                              <SourceBadge source={r.source} />
                            </span>
                          </span>
                        </button>
                        <div className="flex flex-wrap gap-2 border-t border-border-soft p-3">
                          <a
                            href={telHref(r.phone)}
                            aria-label={t('super.inquiries.callFor', { name: r.name })}
                            className={buttonClass({ variant: 'soft', size: 'lg', className: 'min-w-0 grow' })}
                          >
                            <Phone aria-hidden="true" className="size-5" />
                            {t('super.inquiries.call')}
                          </a>
                          <a
                            href={whatsappHref(r.phone)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={t('super.inquiries.whatsappFor', { name: r.name })}
                            className={buttonClass({ variant: 'secondary', size: 'lg', className: 'min-w-0 grow' })}
                          >
                            <WhatsAppIcon className="size-5" />
                            {t('super.inquiries.whatsapp')}
                          </a>
                        </div>
                      </div>
                    </SoftCard>
                  </ListItem>
                ))}
              </AnimatedList>
            )}
            {query.hasNextPage && (
              <div className="mt-4 text-center">
                <Button variant="secondary" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
                  {t('super.inquiries.more')}
                </Button>
              </div>
            )}
          </>
        )}
      </TabPanel>

      <Detail inquiry={open} online={online} busy={setStatus.isPending} onChange={change} onClose={() => setOpen(null)} />
    </section>
  );
}

/** The full message in a dialog, with the ways to answer it. */
function Detail({ inquiry, online, busy, onChange, onClose }) {
  const { t } = useTranslation();
  const r = inquiry;
  if (!r) return null;

  return (
    <Sheet open exit onClose={onClose} variant="dialog" title={r.name}>
      <div className="space-y-4">
        <p className="flex flex-wrap items-center gap-2">
          <StatusBadge status={r.status} />
          <SourceBadge source={r.source} />
          <span className="text-sm text-text-2">
            {t('super.inquiries.received')}: {formatDateTime(r.createdAt)}
          </span>
        </p>

        <dl className="divide-y divide-border-soft rounded-2xl bg-surface-2 px-4">
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
            <dt className="flex w-28 shrink-0 items-center gap-2 text-sm font-medium text-text-2">
              <Phone aria-hidden="true" className="size-4" />
              {t('super.inquiries.phone')}
            </dt>
            <dd dir="ltr" className="w-full min-w-0 break-words tabular-nums text-text sm:w-auto sm:flex-1">
              {r.phone}
            </dd>
          </div>
          {r.restaurantName && (
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
              <dt className="flex w-28 shrink-0 items-center gap-2 text-sm font-medium text-text-2">
                <Building2 aria-hidden="true" className="size-4" />
                {t('super.inquiries.restaurant')}
              </dt>
              <dd className="w-full min-w-0 break-words text-text sm:w-auto sm:flex-1">{r.restaurantName}</dd>
            </div>
          )}
          {r.email && (
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
              <dt className="flex w-28 shrink-0 items-center gap-2 text-sm font-medium text-text-2">
                <Mail aria-hidden="true" className="size-4" />
                {t('super.inquiries.email')}
              </dt>
              <dd dir="ltr" className="w-full min-w-0 break-words text-text sm:w-auto sm:flex-1">
                {r.email}
              </dd>
            </div>
          )}
        </dl>

        <div>
          <h3 className="mb-1 type-label text-text-2">{t('super.inquiries.message')}</h3>
          {/* Plain text: React escapes it, line breaks are kept. */}
          <p className="whitespace-pre-wrap break-words rounded-2xl border border-border-soft bg-surface p-4 text-base text-text">{r.message}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <a href={telHref(r.phone)} className={buttonClass({ size: 'lg', className: 'min-w-0 grow' })}>
            <Phone aria-hidden="true" className="size-5" />
            {t('super.inquiries.call')}
          </a>
          <a href={whatsappHref(r.phone)} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary', size: 'lg', className: 'min-w-0 grow' })}>
            <WhatsAppIcon className="size-5" />
            {t('super.inquiries.whatsapp')}
            <span className="sr-only"> {t('super.inquiries.newTab')}</span>
          </a>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="lg" className="min-w-0 grow" disabled={!online || busy || r.status !== 'new'} onClick={() => onChange(r, 'read')}>
            {t('super.inquiries.markRead')}
          </Button>
          <Button variant="soft" size="lg" className="min-w-0 grow" disabled={!online || busy || r.status === 'handled'} onClick={() => onChange(r, 'handled')}>
            {t('super.inquiries.markHandled')}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
