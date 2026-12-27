import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Building2, Copy } from 'lucide-react';
import PageHeader from '../../components/PageHeader.jsx';
import BackLink from '../../components/staff/BackLink.jsx';
import { Banner, Button, buttonClass, Card, Input, SectionHeader, Select, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage, fieldErrors } from '../../lib/errors.js';
import { useOnline } from '../../lib/syncQueue.js';
import { PLANS } from '../../lib/enums.js';
import { useCreateRestaurant } from './api.js';
import { slugify, toBody, validateRestaurant } from './validate.js';

const EMPTY = { name: '', slug: '', plan: 'free', vatPercent: '', serviceChargePercent: '', phone: '', address: '', ownerName: '', ownerEmail: '' };

// S2: restaurant + first owner in one request. The temporary password comes back exactly once: it lives in this
// component's state only (never in the query cache, a URL or storage) and is gone when the page is left.
export default function RestaurantNewPage() {
  const { t } = useTranslation();
  const online = useOnline();
  const create = useCreateRestaurant();
  const [form, setForm] = useState(EMPTY);
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [created, setCreated] = useState(null);
  const heading = useRef(null);

  useEffect(() => {
    if (created) heading.current?.focus();
  }, [created]);

  const set = (k) => (e) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [k]: value, ...(k === 'name' && !slugTouched && { slug: slugify(value) }) }));
    setErrors((prev) => ({ ...prev, [k === 'ownerName' ? 'owner.name' : k === 'ownerEmail' ? 'owner.email' : k]: undefined }));
  };
  const message = (path) => (errors[path] ? (errors[path].startsWith('super.') ? t(errors[path]) : errors[path]) : undefined);

  function submit(e) {
    e.preventDefault();
    setFormError(null);
    const found = validateRestaurant(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    create.mutate(toBody(form), {
      onSuccess: (data) => {
        setCreated({ name: data.restaurant.name, id: data.restaurant.id, email: data.owner.email, temporaryPassword: data.temporaryPassword });
        create.reset(); // the password must not linger in the mutation cache
      },
      onError: (err) => {
        if (errorCode(err) === 'DUPLICATE') setFormError(t('super.create.duplicate'));
        else {
          setErrors(fieldErrors(err));
          setFormError(errorMessage(t, err));
        }
      },
    });
  }

  async function copyPassword() {
    try {
      await navigator.clipboard.writeText(created.temporaryPassword);
      toast.success(t('super.created.copied'));
    } catch {
      toast.error(t('super.created.copyFailed'));
    }
  }

  if (created) {
    return (
      <section className="mx-auto w-form">
        <Card variant="raised" padding="lg" className="space-y-4">
          <h1 ref={heading} tabIndex={-1} className="type-title">
            {t('super.created.title')}
          </h1>
          <p className="text-text-2">{t('super.created.body', { name: created.name })}</p>
          <dl className="space-y-3">
            <div>
              <dt className="text-sm font-medium text-text-2">{t('super.created.email')}</dt>
              <dd dir="ltr" className="text-lg">
                {created.email}
              </dd>
            </div>
            <div>
              <dt className="text-sm font-medium text-text-2">{t('super.created.password')}</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <code dir="ltr" className="select-all rounded-md bg-surface-2 px-3 py-2 text-lg font-medium">
                  {created.temporaryPassword}
                </code>
                <Button variant="secondary" onClick={copyPassword}>
                  <Copy aria-hidden="true" className="size-5" />
                  {t('super.created.copy')}
                </Button>
              </dd>
            </div>
          </dl>
          <Banner tone="warning">{t('super.created.warning')}</Banner>
          <div className="flex flex-wrap gap-2">
            <Link to={`/super/restaurants/${created.id}`} className={buttonClass()}>
              {t('super.created.view')}
            </Link>
            <Button
              variant="secondary"
              onClick={() => {
                setCreated(null);
                setForm(EMPTY);
                setSlugTouched(false);
              }}
            >
              {t('super.created.another')}
            </Button>
            <Link to="/super" className={buttonClass({ variant: 'ghost' })}>
              {t('super.create.cancel')}
            </Link>
          </div>
        </Card>
      </section>
    );
  }

  return (
    <section className="mx-auto w-form">
      <BackLink to="/super">{t('super.create.cancel')}</BackLink>
      <PageHeader icon={Building2} title={t('super.create.title')} />
      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('super.create.needsInternet')}
        </Banner>
      )}
      <form onSubmit={submit} noValidate className="space-y-6">
        <div>
          <SectionHeader title={t('super.create.restaurantSection')} />
          <Card variant="raised" padding="lg" className="space-y-4">
            <Input label={t('super.create.name')} required value={form.name} onChange={set('name')} error={message('name')} autoComplete="off" />
            <Input
              label={t('super.create.slug')}
              hint={t('super.create.slugHint')}
              required
              dir="ltr"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={form.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set('slug')(e);
              }}
              error={message('slug')}
            />
            <Select label={t('super.create.plan')} value={form.plan} onChange={set('plan')}>
              {PLANS.map((p) => (
                <option key={p} value={p}>
                  {t(`super.plan.${p}`)}
                </option>
              ))}
            </Select>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label={t('super.create.vat')} inputMode="decimal" value={form.vatPercent} onChange={set('vatPercent')} error={message('vatPercent')} />
              <Input label={t('super.create.service')} inputMode="decimal" value={form.serviceChargePercent} onChange={set('serviceChargePercent')} error={message('serviceChargePercent')} />
            </div>
            <Input label={t('super.create.phone')} type="tel" autoComplete="off" value={form.phone} onChange={set('phone')} error={message('phone')} />
            <Input label={t('super.create.address')} autoComplete="off" value={form.address} onChange={set('address')} error={message('address')} />
          </Card>
        </div>

        <div>
          <SectionHeader title={t('super.create.ownerSection')} />
          <Card variant="raised" padding="lg" className="space-y-4">
            <Input label={t('super.create.ownerName')} required autoComplete="off" value={form.ownerName} onChange={set('ownerName')} error={message('owner.name')} />
            <Input
              label={t('super.create.ownerEmail')}
              hint={t('super.create.ownerHint')}
              type="email"
              required
              dir="ltr"
              autoComplete="off"
              value={form.ownerEmail}
              onChange={set('ownerEmail')}
              error={message('owner.email')}
            />
          </Card>
        </div>

        {formError && <Banner tone="danger">{formError}</Banner>}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" loading={create.isPending} disabled={!online}>
            {t('super.create.submit')}
          </Button>
          <Link to="/super" className={buttonClass({ variant: 'ghost', size: 'lg' })}>
            {t('super.create.cancel')}
          </Link>
        </div>
      </form>
    </section>
  );
}
