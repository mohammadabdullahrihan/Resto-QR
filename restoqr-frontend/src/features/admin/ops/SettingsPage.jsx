import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ConciergeBell, Percent, Store } from 'lucide-react';
import PageHeader from '../../../components/PageHeader.jsx';
import { AnimatePresence, m, SPRING } from '../../../components/motion/index.js';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { CardsFormSkeleton } from '../../../components/staff/Skeletons.jsx';
import { useOnline } from '../../../lib/syncQueue.js';
import { errorCode, errorMessage, fieldErrors } from '../../../lib/errors.js';
import { computeTotals, percentToBasisPoints } from '../../../lib/pricing.js';
import { Banner, Button, Input, Money, Switch, toast } from '../../../components/ui/index.js';
import ImageField from '../catalog/ImageField.jsx';
import { uploadLogoImage } from '../catalog/upload.js';
import { InitialsTile, SectionCard } from '../tiles.jsx';
import { useRestaurant, useUpdateRestaurant } from './api.js';
import { QueryError } from './parts.jsx';

// A sample bill for the "what will a customer pay" preview: ৳1,000.00 in paisa. Display only: the server prices every order.
const SAMPLE_SUBTOTAL = 100_000;

/** "7.5" -> 7.5; null when it is not a percentage with at most 2 decimals between 0 and 100 (pricing.js decides). */
function parsePercent(text) {
  const s = String(text).trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  try {
    const value = Number(s);
    percentToBasisPoints(value);
    return value;
  } catch {
    return null;
  }
}

const initial = (r) => ({
  name: r.name,
  phone: r.phone ?? '',
  address: r.address ?? '',
  vatPercent: String(r.vatPercent),
  serviceChargePercent: String(r.serviceChargePercent),
  requireWaiterConfirm: r.settings.requireWaiterConfirm,
  ordersEnabled: r.settings.ordersEnabled,
});

// The logo is saved on its own as soon as the upload finishes (or the owner removes it): it does not wait for the
// form's Save button, and it is never part of that form's "only what changed" body.
const logoBody = (image) => (image ? { publicId: image.publicId, url: image.url, width: image.width, height: image.height } : null);

function LogoSection({ restaurant }) {
  const { t } = useTranslation();
  const online = useOnline();
  const update = useUpdateRestaurant();
  const [error, setError] = useState(null);
  const [retry, setRetry] = useState(null); // the image whose save failed (an uploaded file is not lost)

  async function save(image) {
    setError(null);
    setRetry(null);
    try {
      await update.mutateAsync({ logo: logoBody(image) });
      toast.success(t(image ? 'ops.settings.logo.saved' : 'ops.settings.logo.removed'));
    } catch (err) {
      setError(errorMessage(t, err));
      if (image) setRetry(image);
    }
  }

  return (
    <SoftCard elevate="lg" innerClassName="space-y-4 p-4 md:p-5">
      <div className="flex items-center gap-3">
        <InitialsTile name={restaurant.name} image={restaurant.logo} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="break-words type-heading text-text">{restaurant.name}</p>
          {restaurant.slug && (
            <p className="type-meta">
              {t('ops.settings.code')}: <span dir="ltr">{restaurant.slug}</span>
            </p>
          )}
        </div>
      </div>
      <ImageField
        value={restaurant.logo}
        onChange={save}
        disabled={!online || update.isPending}
        upload={uploadLogoImage}
        i18nKey="ops.settings.logo"
        fit="contain"
        previewClassName="h-24 w-full max-w-xs rounded-xl border border-border-soft"
      />
      {update.isPending && (
        <p role="status" className="text-sm text-text-2">
          {t('ops.settings.logo.saving')}
        </p>
      )}
      {error && (
        <Banner
          tone="danger"
          action={
            retry && (
              <Button variant="secondary" onClick={() => save(retry)}>
                {t('common.retry')}
              </Button>
            )
          }
        >
          {error}
        </Banner>
      )}
    </SoftCard>
  );
}

function SettingsForm({ restaurant }) {
  const { t } = useTranslation();
  const online = useOnline();
  const update = useUpdateRestaurant();
  const [form, setForm] = useState(() => initial(restaurant));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [saved, setSaved] = useState(false); // the "saved" tick beside the button, until the next edit
  const set = (key) => (value) => {
    setSaved(false);
    setForm((f) => ({ ...f, [key]: value }));
  };

  const vat = parsePercent(form.vatPercent);
  const service = parsePercent(form.serviceChargePercent);
  const preview = vat !== null && service !== null ? computeTotals([{ unitPrice: SAMPLE_SUBTOTAL, qty: 1 }], vat, service) : null;

  async function submit() {
    const next = {};
    if (!form.name.trim()) next.name = t('ops.settings.nameRequired');
    if (vat === null) next.vatPercent = t('ops.settings.percentInvalid');
    if (service === null) next.serviceChargePercent = t('ops.settings.percentInvalid');
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;

    // Only what changed is sent, so the audit trail records exactly that.
    const before = initial(restaurant);
    const body = {};
    if (form.name.trim() !== before.name) body.name = form.name.trim();
    if (form.phone.trim() !== before.phone) body.phone = form.phone.trim();
    if (form.address.trim() !== before.address) body.address = form.address.trim();
    if (vat !== parsePercent(before.vatPercent)) body.vatPercent = vat;
    if (service !== parsePercent(before.serviceChargePercent)) body.serviceChargePercent = service;
    for (const k of ['requireWaiterConfirm', 'ordersEnabled']) if (form[k] !== before[k]) body[k] = form[k];
    if (!Object.keys(body).length) {
      toast.info(t('ops.settings.nothingChanged'));
      return;
    }

    try {
      const result = await update.mutateAsync(body);
      setForm(initial(result));
      setSaved(true);
      toast.success(t('ops.settings.saved'));
    } catch (err) {
      if (errorCode(err) === 'VALIDATION_ERROR') {
        const fields = Object.fromEntries(Object.keys(fieldErrors(err)).map((k) => [k, t('errors.VALIDATION_ERROR')]));
        setErrors(fields);
        if (!Object.keys(fields).length) setFormError(errorMessage(t, err));
      } else {
        setFormError(errorMessage(t, err));
      }
    }
  }

  return (
    <form
      className="max-w-5xl space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {!online && <Banner tone="warning">{t('offline.needsInternet')}</Banner>}

      <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
        <div className="space-y-6">
          <LogoSection restaurant={restaurant} />

          <SectionCard icon={Store} title={t('ops.settings.profile')} hint={t('ops.settings.profileHint')}>
            <Input label={t('ops.settings.name')} value={form.name} maxLength={100} onChange={(e) => set('name')(e.target.value)} error={errors.name} />
            <Input label={t('ops.settings.phone')} type="tel" dir="ltr" value={form.phone} maxLength={30} onChange={(e) => set('phone')(e.target.value)} error={errors.phone} />
            <Input label={t('ops.settings.address')} value={form.address} maxLength={200} onChange={(e) => set('address')(e.target.value)} error={errors.address} />
          </SectionCard>
        </div>

        <div className="space-y-6">
          <SectionCard icon={Percent} tone="warning" title={t('ops.settings.rates')} hint={t('ops.settings.ratesHint')}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t('ops.settings.vat')}
                hint={t('ops.settings.percentHint')}
                inputMode="decimal"
                dir="ltr"
                value={form.vatPercent}
                onChange={(e) => set('vatPercent')(e.target.value)}
                error={errors.vatPercent}
              />
              <Input
                label={t('ops.settings.serviceCharge')}
                hint={t('ops.settings.percentHint')}
                inputMode="decimal"
                dir="ltr"
                value={form.serviceChargePercent}
                onChange={(e) => set('serviceChargePercent')(e.target.value)}
                error={errors.serviceChargePercent}
              />
            </div>
            {preview && (
              <p className="rounded-xl bg-brand-soft p-3 text-sm text-brand-soft-fg">
                {t('ops.settings.preview')} <Money paisa={SAMPLE_SUBTOTAL} /> + {t('common.vat')} <Money paisa={preview.vat} /> + {t('common.serviceCharge')}{' '}
                <Money paisa={preview.serviceCharge} /> = <Money paisa={preview.total} />
              </p>
            )}
            <p className="text-sm text-text-2">{t('ops.settings.ratesNote')}</p>
          </SectionCard>

          <SectionCard icon={ConciergeBell} tone="info" title={t('ops.settings.ordering')} hint={t('ops.settings.orderingHint')}>
            <div className="space-y-3">
              <Switch
                layout="row"
                checked={form.ordersEnabled}
                onChange={set('ordersEnabled')}
                label={t('ops.settings.ordersEnabled')}
                hint={form.ordersEnabled ? t('ops.settings.ordersEnabledOn') : t('ops.settings.ordersEnabledOff')}
              />
              <Switch
                layout="row"
                checked={form.requireWaiterConfirm}
                onChange={set('requireWaiterConfirm')}
                label={t('ops.settings.requireWaiterConfirm')}
                hint={t('ops.settings.requireWaiterConfirmHint')}
              />
            </div>
          </SectionCard>
        </div>
      </div>

      {formError && <Banner tone="danger">{formError}</Banner>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" loading={update.isPending} disabled={!online}>
          {t('common.save')}
        </Button>
        {/* A visual tick only: the toast already announces the save to screen readers, so this is hidden from them. */}
        <p aria-hidden="true" className="min-h-6">
          <AnimatePresence>
            {saved && (
              <m.span initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={SPRING} className="inline-flex items-center gap-2 font-medium text-success">
                <Check aria-hidden="true" className="size-5" />
                {t('ops.settings.saved')}
              </m.span>
            )}
          </AnimatePresence>
        </p>
      </div>
    </form>
  );
}

export default function SettingsPage() {
  const { t } = useTranslation();
  const query = useRestaurant();
  return (
    <section>
      <PageHeader title={t('ops.settings.title')} subtitle={t('ops.settings.subtitle')} />
      {query.isPending && <CardsFormSkeleton />}
      {query.isError && <QueryError error={query.error} onRetry={() => query.refetch()} />}
      {query.data && <SettingsForm key={query.data.id} restaurant={query.data} />}
    </section>
  );
}
