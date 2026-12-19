import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, ConfirmDialog, Input, Sheet, toast } from '../../../components/ui/index.js';
import { errorCode, errorMessage } from '../../../lib/errors.js';
import { useDeleteCategory, useSaveCategory } from './api.js';
import Switch from './Switch.jsx';

/** Add or edit one category (A1). Mount it only while open: it starts from `category` every time. */
export default function CategorySheet({ category, online, onClose, onSaved, onDeleted }) {
  const { t } = useTranslation();
  const formId = useId();
  const save = useSaveCategory();
  const remove = useDeleteCategory();
  const initial = { nameBn: category?.nameBn ?? '', nameEn: category?.nameEn ?? '', isActive: category?.isActive ?? true };
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const dirty = form.nameBn !== initial.nameBn || form.nameEn !== initial.nameEn || form.isActive !== initial.isActive;
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function validate() {
    const next = {};
    const bn = form.nameBn.trim();
    if (!bn) next.nameBn = t('catalog.category.nameRequired');
    else if (bn.length > 60) next.nameBn = t('catalog.category.tooLong', { max: 60 });
    if (form.nameEn.trim().length > 60) next.nameEn = t('catalog.category.tooLong', { max: 60 });
    return next;
  }

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    const body = { nameBn: form.nameBn.trim(), nameEn: form.nameEn.trim(), isActive: form.isActive };
    if (!category && !body.nameEn) delete body.nameEn;
    try {
      const saved = await save.mutateAsync({ id: category?.id, ...body });
      toast.success(t('catalog.category.saved'));
      onSaved(saved);
    } catch (err) {
      if (errorCode(err) === 'DUPLICATE') setErrors({ nameBn: t('catalog.category.duplicate') });
      else setFormError(errorMessage(t, err));
    }
  }

  async function doDelete() {
    try {
      await remove.mutateAsync(category.id);
      toast.success(t('catalog.category.deleted'));
      onDeleted(category.id);
    } catch (err) {
      setConfirmDelete(false);
      // IN_USE ("move or delete the items first") is the common one; errorMessage maps it.
      toast.error(errorMessage(t, err));
    }
  }

  return (
    <>
      {/* While the delete question is up the form hides (its state is kept), so only one dialog traps focus. */}
      <Sheet
        open={!confirmDelete}
        variant="dialog"
        dirty={dirty}
        onClose={onClose}
        title={category ? t('catalog.category.editTitle') : t('catalog.category.newTitle')}
        footer={
          <>
            {category && (
              <Button variant="danger" className="mr-auto" disabled={!online} onClick={() => setConfirmDelete(true)}>
                {t('catalog.category.delete')}
              </Button>
            )}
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
          <Input label={t('catalog.category.nameBn')} value={form.nameBn} onChange={set('nameBn')} error={errors.nameBn} maxLength={60} autoComplete="off" data-autofocus />
          <Input label={t('catalog.category.nameEn')} value={form.nameEn} onChange={set('nameEn')} error={errors.nameEn} maxLength={60} autoComplete="off" />
          <div className="flex items-center justify-between gap-3">
            <span className="text-base text-text">{t('catalog.category.active')}</span>
            <Switch
              checked={form.isActive}
              onChange={(isActive) => setForm((f) => ({ ...f, isActive }))}
              name={t('catalog.category.active')}
              onLabel={t('catalog.on')}
              offLabel={t('catalog.off')}
            />
          </div>
        </form>
      </Sheet>
      <ConfirmDialog
        open={confirmDelete}
        tone="danger"
        title={t('catalog.category.deleteTitle')}
        body={t('catalog.category.deleteBody')}
        confirmLabel={t('common.delete')}
        busy={remove.isPending}
        onConfirm={doDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
