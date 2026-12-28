import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Input, Sheet, toast } from '../../components/ui/index.js';
import { errorCode, errorMessage, fieldErrors } from '../../lib/errors.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useCreateOutlet } from './api.js';
import { outletBody, slugify, validateOutlet } from './validate.js';

const EMPTY = { name: '', slug: '', phone: '', address: '' };

/**
 * "Add an outlet" (D71): a new restaurant account in the same group as `restaurant`. The code is made from the name until it is edited by
 * hand, like in the new-restaurant form. VAT, service charge and plan are not asked: the server copies them from this restaurant.
 */
export default function AddOutletDialog({ restaurant, onClose }) {
  const { t } = useTranslation();
  const online = useOnline();
  const create = useCreateOutlet();
  const [form, setForm] = useState(EMPTY);
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const dirty = Object.values(form).some((v) => v.trim() !== '');

  const set = (k) => (e) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [k]: value, ...(k === 'name' && !slugTouched && { slug: slugify(value) }) }));
    setErrors((prev) => ({ ...prev, [k]: undefined }));
  };
  const message = (path) => (errors[path] ? (errors[path].startsWith('super.') ? t(errors[path]) : errors[path]) : undefined);

  function submit(e) {
    e.preventDefault();
    setFormError(null);
    const found = validateOutlet(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    create.mutate(
      { id: restaurant.id, ...outletBody(form) },
      {
        onSuccess: (outlet) => {
          toast.success(t('super.outlet.created', { name: outlet?.name ?? form.name.trim() }));
          onClose();
        },
        onError: (err) => {
          if (errorCode(err) === 'DUPLICATE') setErrors({ slug: t('super.outlet.duplicate') });
          else {
            setErrors(fieldErrors(err));
            setFormError(errorMessage(t, err));
          }
        },
      },
    );
  }

  return (
    <Sheet
      open
      exit={!create.isPending}
      onClose={onClose}
      variant="dialog"
      title={t('super.outlet.title')}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="add-outlet-form" loading={create.isPending} disabled={!online}>
            {t('super.outlet.submit')}
          </Button>
        </>
      }
    >
      <form id="add-outlet-form" onSubmit={submit} noValidate className="space-y-4">
        <p className="text-text-2">{t('super.outlet.intro', { name: restaurant.name })}</p>
        <Input label={t('super.create.name')} required value={form.name} onChange={set('name')} error={message('name')} autoComplete="off" data-autofocus />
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
        <Input label={t('super.create.phone')} type="tel" autoComplete="off" value={form.phone} onChange={set('phone')} error={message('phone')} />
        <Input label={t('super.create.address')} autoComplete="off" value={form.address} onChange={set('address')} error={message('address')} />
        <Banner tone="info">{t('super.outlet.inherits')}</Banner>
        {!online && <Banner tone="warning">{t('super.create.needsInternet')}</Banner>}
        {formError && <Banner tone="danger">{formError}</Banner>}
      </form>
    </Sheet>
  );
}
