import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Settings } from 'lucide-react';
import PageHeader from '../../../components/PageHeader.jsx';
import { useOnline } from '../../../lib/syncQueue.js';
import { errorCode, errorMessage, fieldErrors } from '../../../lib/errors.js';
import { computeTotals, percentToBasisPoints } from '../../../lib/pricing.js';
import { Banner, Button, Card, Input, Money, SectionHeader, Skeleton, Switch, toast } from '../../../components/ui/index.js';
import ImageField from '../catalog/ImageField.jsx';
import { uploadLogoImage } from '../catalog/upload.js';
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
    <Card variant="raised" padding="lg" className="space-y-4">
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
    </Card>
  );
}

function SettingsForm({ restaurant }) {
  const { t } = useTranslation();
  const online = useOnline();
  const update = useUpdateRestaurant();
  const [form, setForm] = useState(() => initial(restaurant));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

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
      const saved = await update.mutateAsync(body);
      setForm(initial(saved));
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
      className="w-form space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {!online && <Banner tone="warning">{t('offline.needsInternet')}</Banner>}

      <LogoSection restaurant={restaurant} />

      <div>
        <SectionHeader title={t('ops.settings.profile')} subtitle={t('ops.settings.profileHint')} />
        <Card variant="raised" padding="lg" className="space-y-4">
          <Input label={t('ops.settings.name')} value={form.name} maxLength={100} onChange={(e) => set('name')(e.target.value)} error={errors.name} />
          <Input label={t('ops.settings.phone')} type="tel" dir="ltr" value={form.phone} maxLength={30} onChange={(e) => set('phone')(e.target.value)} error={errors.phone} />
          <Input label={t('ops.settings.address')} value={form.address} maxLength={200} onChange={(e) => set('address')(e.target.value)} error={errors.address} />
        </Card>
      </div>

      <div>
        <SectionHeader title={t('ops.settings.rates')} subtitle={t('ops.settings.ratesHint')} />
        <Card variant="raised" padding="lg" className="space-y-4">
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
              {t('ops.settings.preview')} <Money paisa={SAMPLE_SUBTOTAL} /> + {t('common.vat')} <Money paisa={preview.vat} /> + {t('common.serviceCharge')} <Money paisa={preview.serviceCharge} /> = <Money paisa={preview.total} />
            </p>
          )}
          <p className="text-sm text-text-2">{t('ops.settings.ratesNote')}</p>
        </Card>
      </div>

      <div>
        <SectionHeader title={t('ops.settings.ordering')} subtitle={t('ops.settings.orderingHint')} />
        <Card variant="raised" padding="lg" className="space-y-3">
          <Switch
            layout="row"
            checked={form.ordersEnabled}
            onChange={set('ordersEnabled')}
            label={t('ops.settings.ordersEnabled')}
            hint={form.ordersEnabled ? t('ops.settings.ordersEnabledOn') : t('ops.settings.ordersEnabledOff')}
          />
          <Switch layout="row" checked={form.requireWaiterConfirm} onChange={set('requireWaiterConfirm')} label={t('ops.settings.requireWaiterConfirm')} hint={t('ops.settings.requireWaiterConfirmHint')} />
        </Card>
      </div>

      {formError && <Banner tone="danger">{formError}</Banner>}
      <Button type="submit" size="lg" loading={update.isPending} disabled={!online}>
        {t('common.save')}
      </Button>
    </form>
  );
}

export default function SettingsPage() {
  const { t } = useTranslation();
  const query = useRestaurant();
  return (
    <section>
      <PageHeader icon={Settings} title={t('ops.settings.title')} subtitle={t('ops.settings.subtitle')} />
      {query.isPending && (
        <div className="w-form space-y-4" aria-busy="true">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      )}
      {query.isError && <QueryError error={query.error} onRetry={() => query.refetch()} />}
      {query.data && <SettingsForm key={query.data.id} restaurant={query.data} />}
    </section>
  );
}
