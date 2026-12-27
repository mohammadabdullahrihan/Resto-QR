import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Input, Sheet, toast } from '../../../components/ui/index.js';
import { errorCode, errorMessage } from '../../../lib/errors.js';
import { westernDigits } from './taka.js';
import { useSaveTable } from './api.js';

const parseCapacity = (text) => {
  const s = westernDigits(text).trim();
  return /^\d{1,3}$/.test(s) ? Number(s) : null;
};

/** Add or edit a table (A3). Mount it only while open. */
export default function TableSheet({ table, online, onClose, onSaved }) {
  const { t } = useTranslation();
  const formId = useId();
  const save = useSaveTable();
  const initial = { label: table?.label ?? '', section: table?.section ?? '', capacity: table ? String(table.capacity) : '' };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const dirty = Object.keys(initial).some((k) => form[k] !== initial[k]);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const found = {};
    const label = form.label.trim();
    if (!label) found.label = t('catalog.tables.labelRequired');
    else if (label.length > 20) found.label = t('catalog.tables.tooLong', { max: 20 });
    if (form.section.trim().length > 40) found.section = t('catalog.tables.tooLong', { max: 40 });
    const capacity = form.capacity.trim() === '' ? undefined : parseCapacity(form.capacity);
    if (capacity === null || (capacity !== undefined && (capacity < 1 || capacity > 50))) found.capacity = t('catalog.tables.capacityInvalid');
    setErrors(found);
    if (Object.keys(found).length) return;

    const body = { label, ...(capacity !== undefined && { capacity }) };
    const section = form.section.trim();
    if (section || table) body.section = section; // editing may clear the section
    try {
      await save.mutateAsync({ id: table?.id, ...body });
      toast.success(t('catalog.tables.saved'));
      onSaved();
    } catch (err) {
      if (errorCode(err) === 'DUPLICATE') setErrors({ label: t('catalog.tables.duplicate') });
      else setFormError(errorMessage(t, err));
    }
  }

  return (
    <Sheet
      open
      exit
      variant="dialog"
      dirty={dirty}
      onClose={onClose}
      title={table ? t('catalog.tables.editTitle') : t('catalog.tables.newTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form={formId} loading={save.isPending} disabled={!online}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        {formError && <Banner tone="danger">{formError}</Banner>}
        <Input label={t('catalog.tables.label')} value={form.label} onChange={set('label')} error={errors.label} maxLength={20} autoComplete="off" data-autofocus />
        <Input label={t('catalog.tables.section')} value={form.section} onChange={set('section')} error={errors.section} maxLength={40} autoComplete="off" />
        <Input
          label={t('catalog.tables.capacity')}
          hint={table ? undefined : t('catalog.tables.capacityHint')}
          value={form.capacity}
          onChange={set('capacity')}
          error={errors.capacity}
          inputMode="numeric"
          autoComplete="off"
        />
      </form>
    </Sheet>
  );
}
