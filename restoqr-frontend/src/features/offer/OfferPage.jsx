import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageHeader from '../../components/PageHeader.jsx';
import { Banner, Button, Card, Input, SectionHeader, Skeleton, toast } from '../../components/ui/index.js';
import { errorMessage, fieldErrors } from '../../lib/errors.js';
import { formatDateTime } from '../../lib/format.js';
import { formatTaka, fromPaisa, toPaisa } from '../../lib/money.js';
import { useOnline } from '../../lib/syncQueue.js';
import SuperNav from '../super/SuperNav.jsx';
import { OfferPrice, OfferStrip } from './OfferParts.jsx';
import { useEndOffer, useSaveOffer, useSuperOffer } from './offerApi.js';

const PRESET_DAYS = [3, 7, 14, 30];
const pad = (n) => String(n).padStart(2, '0');
/** A Date as the value of a datetime-local input (the device's own time zone). */
const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const inDays = (n) => {
  const d = new Date(Date.now() + n * 86_400_000);
  d.setSeconds(0, 0);
  return d;
};

function initialForm(offer) {
  return {
    regular: offer ? fromPaisa(offer.regularPaisa).replace(/\.00$/, '') : '',
    offer: offer ? fromPaisa(offer.offerPaisa).replace(/\.00$/, '') : '',
    endsAt: offer?.running ? toLocalInput(new Date(offer.endsAt)) : toLocalInput(inDays(7)),
    labelBn: offer?.labelBn ?? '',
    labelEn: offer?.labelEn ?? '',
  };
}

/** What the website would show for the typed values, or null while they are not a valid offer yet. Same rounding as the server. */
function previewOf(form) {
  const regularPaisa = toPaisa(form.regular);
  const offerPaisa = toPaisa(form.offer);
  const end = new Date(form.endsAt);
  if (regularPaisa === null || offerPaisa === null || !regularPaisa || !offerPaisa || offerPaisa >= regularPaisa || Number.isNaN(end.getTime())) return null;
  return {
    regularPaisa,
    offerPaisa,
    savePaisa: regularPaisa - offerPaisa,
    percentOff: Math.round(((regularPaisa - offerPaisa) * 100) / regularPaisa),
    endsAt: end.toISOString(),
    labelBn: form.labelBn.trim() || null,
    labelEn: form.labelEn.trim() || null,
  };
}

// S5: the website's time-limited offer (D63). The super admin sets two prices and one real end time; the public site shows the struck
// regular price, the offer price and a countdown until that moment, then goes back to the normal price by itself.
export default function OfferPage() {
  const { t } = useTranslation();
  const online = useOnline();
  const query = useSuperOffer();
  const offer = query.data?.offer ?? null;
  return (
    <section>
      <PageHeader title={t('super.offer.title')} subtitle={t('super.offer.subtitle')} />
      <SuperNav />
      {query.isPending ? (
        <Skeleton className="h-96 w-full rounded-2xl" />
      ) : query.isError ? (
        <Banner tone="danger">{errorMessage(t, query.error)}</Banner>
      ) : (
        // Keyed by what was saved, so the form starts from the saved offer again after a save or an end.
        <OfferEditor key={offer ? `${offer.updatedAt}-${offer.running}` : 'none'} offer={offer} online={online} />
      )}
    </section>
  );
}

function OfferEditor({ offer, online }) {
  const { t } = useTranslation();
  const save = useSaveOffer();
  const end = useEndOffer();
  const [form, setForm] = useState(() => initialForm(offer));
  const [errors, setErrors] = useState({});
  const [confirmEnd, setConfirmEnd] = useState(false);
  const preview = previewOf(form);
  const running = Boolean(offer?.running);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const message = (key) => errors[key] ?? undefined;

  const problem = () => {
    if (!preview) {
      const regular = toPaisa(form.regular);
      const offerPrice = toPaisa(form.offer);
      if (!regular) return { regular: t('super.offer.errPrice') };
      if (!offerPrice) return { offer: t('super.offer.errPrice') };
      if (offerPrice >= regular) return { offer: t('super.offer.errLower') };
      return { endsAt: t('super.offer.errEnd') };
    }
    const ms = Date.parse(preview.endsAt) - Date.now();
    if (ms < 60_000) return { endsAt: t('super.offer.errPast') };
    if (ms > 90 * 86_400_000) return { endsAt: t('super.offer.errFar') };
    return null;
  };

  function submit(e) {
    e.preventDefault();
    const found = problem();
    setErrors(found ?? {});
    if (found) return;
    save.mutate(
      { regularPaisa: preview.regularPaisa, offerPaisa: preview.offerPaisa, endsAt: preview.endsAt, labelBn: form.labelBn.trim(), labelEn: form.labelEn.trim() },
      {
        onSuccess: () => toast.success(t(running ? 'super.offer.updated' : 'super.offer.started')),
        onError: (err) => {
          const fields = fieldErrors(err);
          setErrors({ regular: fields.regularPaisa, offer: fields.offerPaisa, endsAt: fields.endsAt });
          toast.error(errorMessage(t, err));
        },
      },
    );
  }

  function endNow() {
    end.mutate(undefined, {
      onSuccess: () => toast.success(t('super.offer.ended')),
      onError: (err) => toast.error(errorMessage(t, err)),
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form onSubmit={submit} noValidate className="space-y-5 lg:col-span-5">
        {running ? (
          <Banner tone="success">{t('super.offer.runningUntil', { date: formatDateTime(offer.endsAt) })}</Banner>
        ) : (
          <Banner tone="info">{offer ? t('super.offer.notRunning', { date: formatDateTime(offer.endsAt) }) : t('super.offer.none')}</Banner>
        )}
        <Card className="space-y-4">
          <SectionHeader title={t('super.offer.prices')} />
          <Input label={t('super.offer.regular')} hint={t('super.offer.regularHint')} inputMode="decimal" value={form.regular} onChange={set('regular')} error={message('regular')} autoComplete="off" />
          <Input label={t('super.offer.offerPrice')} hint={t('super.offer.offerHint')} inputMode="decimal" value={form.offer} onChange={set('offer')} error={message('offer')} autoComplete="off" />
        </Card>
        <Card className="space-y-4">
          <SectionHeader title={t('super.offer.when')} />
          <Input type="datetime-local" label={t('super.offer.endsAt')} hint={t('super.offer.endsHint')} value={form.endsAt} onChange={set('endsAt')} error={message('endsAt')} />
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('super.offer.presets')}>
            {PRESET_DAYS.map((d) => (
              <Button key={d} variant="secondary" onClick={() => setForm((f) => ({ ...f, endsAt: toLocalInput(inDays(d)) }))}>
                {t('super.offer.days', { count: d })}
              </Button>
            ))}
          </div>
        </Card>
        <Card className="space-y-4">
          <SectionHeader title={t('super.offer.words')} />
          <Input label={t('super.offer.labelBn')} hint={t('super.offer.labelHint')} maxLength={60} value={form.labelBn} onChange={set('labelBn')} />
          <Input label={t('super.offer.labelEn')} maxLength={60} value={form.labelEn} onChange={set('labelEn')} />
        </Card>
        {!online && <Banner tone="warning">{t('super.offer.offline')}</Banner>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending} disabled={!online}>
            {t(running ? 'super.offer.update' : 'super.offer.start')}
          </Button>
          {running &&
            (confirmEnd ? (
              <>
                <Button variant="danger" loading={end.isPending} disabled={!online} onClick={endNow}>
                  {t('super.offer.endConfirm')}
                </Button>
                <Button variant="ghost" onClick={() => setConfirmEnd(false)}>
                  {t('super.offer.keep')}
                </Button>
              </>
            ) : (
              <Button variant="secondary" onClick={() => setConfirmEnd(true)}>
                {t('super.offer.end')}
              </Button>
            ))}
        </div>
      </form>

      <div className="space-y-4 lg:col-span-7">
        <SectionHeader title={t('super.offer.preview')} />
        {preview ? (
          <>
            <p className="text-sm text-text-2">{t('super.offer.previewBar')}</p>
            <div className="overflow-hidden rounded-2xl border border-border-soft">
              <OfferStrip offer={preview} preview />
            </div>
            <p className="text-sm text-text-2">{t('super.offer.previewCard')}</p>
            <Card className="relative max-w-md pt-6">
              <OfferPrice offer={preview} />
            </Card>
            <Banner tone="info">
              {t('super.offer.honest', { regular: formatTaka(preview.regularPaisa), date: formatDateTime(preview.endsAt) })}
            </Banner>
          </>
        ) : (
          <Banner tone="info">{t('super.offer.previewEmpty')}</Banner>
        )}
      </div>
    </div>
  );
}
