import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import { Banner, Button, buttonClass, Card, Chip, ConfirmDialog, EmptyState, Input, Select, Switch, Textarea, toast } from '../../../components/ui/index.js';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import BackLink from '../../../components/staff/BackLink.jsx';
import { EditorSkeleton } from '../../../components/staff/Skeletons.jsx';
import PageHeader from '../../../components/PageHeader.jsx';
import { HOME_BY_ROLE } from '../../../lib/auth.js';
import { ALLERGENS } from '../../../lib/enums.js';
import { errorCode, errorMessage, fieldErrors } from '../../../lib/errors.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { useAuthStore } from '../../../stores/authStore.js';
import { useCategories, useMenuItem, useSaveItem } from './api.js';
import ImageField from './ImageField.jsx';
import { blankForm, blankVariant, formFromItem, MAX_VARIANTS, snapshot, toPayload, validateItem, variantTotal } from './itemForm.js';

function ItemForm({ item, categories, defaultCategoryId }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const online = useOnline();
  const save = useSaveItem();
  const isNew = !item;
  const [initial] = useState(() => (item ? formFromItem(item) : blankForm(defaultCategoryId)));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const formRef = useRef(null);
  const leaving = useRef(false); // set right before a deliberate navigation (after a save) so the guard stays quiet

  const dirty = snapshot(form) !== snapshot(initial);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname);

  // Closing the tab or reloading with unsaved work asks first (the browser shows its own wording).
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggleAllergen = (id) => setForm((f) => ({ ...f, allergens: f.allergens.includes(id) ? f.allergens.filter((a) => a !== id) : [...f.allergens, id] }));
  const setVariant = (key, patch) => setForm((f) => ({ ...f, variants: f.variants.map((v) => (v.key === key ? { ...v, ...patch } : v)) }));

  async function submit(e) {
    e.preventDefault();
    setFormError(null);
    const found = validateItem(form, t);
    setErrors(found);
    if (Object.keys(found).length) {
      setTimeout(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus(), 0);
      return;
    }
    try {
      await save.mutateAsync({ id: item?.id, body: toPayload(form, { initial, isNew }) });
      toast.success(t(isNew ? 'catalog.editor.created' : 'catalog.editor.saved'));
      leaving.current = true;
      navigate('/admin/menu');
    } catch (err) {
      // Server-side field errors come in English: show our own wording under the field, keep what was typed.
      const fromServer = fieldErrors(err);
      if (Object.keys(fromServer).length) {
        setErrors(
          Object.fromEntries(Object.keys(fromServer).map((path) => [path.replace(/\.priceDelta$/, '.delta').replace(/^image\..*/, 'image'), t('catalog.editor.errors.invalid')])),
        );
      }
      setFormError(errorCode(err) === 'NOT_FOUND' ? t('catalog.editor.categoryGone') : errorMessage(t, err));
    }
  }

  const noCategories = categories.length === 0;
  return (
    <>
      <form ref={formRef} onSubmit={submit} noValidate className="max-w-5xl space-y-4">
        {!online && <Banner tone="warning">{t('offline.needsInternet')}</Banner>}
        {formError && <Banner tone="danger">{formError}</Banner>}
        <p className="text-sm text-text-2">{t('common.requiredLegend')}</p>
        {noCategories && (
          <Banner
            tone="warning"
            action={
              <Link to="/admin/menu" className={buttonClass({ variant: 'secondary' })}>
                {t('catalog.editor.goToMenu')}
              </Link>
            }
          >
            {t('catalog.editor.noCategories')}
          </Banner>
        )}

        <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
          {/* The photo comes first (and sits in the right column from lg): a dish is recognised by its picture. */}
          <div className="space-y-4 lg:col-start-3 lg:row-start-1 lg:sticky lg:top-sidebar">
            <SoftCard innerClassName="space-y-3 p-4">
              <ImageField value={form.image} onChange={(image) => setForm((f) => ({ ...f, image }))} onBusyChange={setUploading} disabled={!online} />
              {errors.image && (
                <p role="alert" className="text-sm text-danger">
                  {errors.image}
                </p>
              )}
            </SoftCard>
            <SoftCard innerClassName="space-y-3 p-4">
              <Switch
                layout="row"
                checked={form.isAvailable}
                onChange={(isAvailable) => setForm((f) => ({ ...f, isAvailable }))}
                label={t('catalog.editor.availability')}
                onLabel={t('catalog.items.available')}
                offLabel={t('catalog.items.soldOut')}
              />
              {!isNew && <Switch layout="row" checked={form.isActive} onChange={(isActive) => setForm((f) => ({ ...f, isActive }))} label={t('catalog.editor.visible')} />}
            </SoftCard>
          </div>

          <SoftCard className="lg:col-span-2 lg:col-start-1 lg:row-start-1" innerClassName="space-y-4 p-4 md:p-5">
            <Input label={t('catalog.editor.nameBn')} required value={form.nameBn} onChange={set('nameBn')} error={errors.nameBn} maxLength={80} autoComplete="off" />
            <Input label={t('catalog.editor.nameEn')} value={form.nameEn} onChange={set('nameEn')} error={errors.nameEn} maxLength={80} autoComplete="off" />
            <Textarea label={t('catalog.editor.descriptionBn')} value={form.descriptionBn} onChange={set('descriptionBn')} error={errors.descriptionBn} maxLength={500} rows={3} />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label={t('catalog.editor.price')}
                required
                hint={t('catalog.editor.priceHint')}
                value={form.price}
                onChange={set('price')}
                error={errors.price}
                inputMode="decimal"
                autoComplete="off"
              />
              <Select label={t('catalog.editor.category')} required value={form.categoryId} onChange={set('categoryId')} error={errors.categoryId}>
                <option value="">{t('catalog.editor.categoryPlaceholder')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameBn}
                  </option>
                ))}
              </Select>
              <Input
                label={t('catalog.editor.prepTime')}
                hint={t('catalog.editor.prepHint')}
                value={form.prepTimeMin}
                onChange={set('prepTimeMin')}
                error={errors.prepTimeMin}
                inputMode="numeric"
                autoComplete="off"
              />
              <Input
                label={t('catalog.editor.stock')}
                hint={t('catalog.editor.stockHint')}
                value={form.stockQty}
                onChange={set('stockQty')}
                error={errors.stockQty}
                inputMode="numeric"
                autoComplete="off"
              />
              <Input label={t('catalog.editor.tags')} hint={t('catalog.editor.tagsHint')} value={form.tags} onChange={set('tags')} error={errors.tags} autoComplete="off" />
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-text">{t('catalog.editor.allergens')}</legend>
              <p className="text-sm text-text-2">{t('catalog.editor.allergensHint')}</p>
              <div className="flex flex-wrap gap-2">
                {ALLERGENS.map((id) => (
                  <Chip key={id} active={form.allergens.includes(id)} icon={form.allergens.includes(id) ? TriangleAlert : undefined} onClick={() => toggleAllergen(id)}>
                    {t(`common.allergen.${id}`)}
                  </Chip>
                ))}
              </div>
            </fieldset>

            <fieldset className="space-y-3">
              <legend className="text-sm font-medium text-text">{t('catalog.editor.variants')}</legend>
              <p className="text-sm text-text-2">{t('catalog.editor.variantsHint')}</p>
              {form.variants.map((v, i) => {
                const total = variantTotal(form, v);
                return (
                  <Card key={v.key} className="flex flex-wrap items-start gap-3 p-3">
                    <div className="min-w-0 flex-1 basis-40">
                      <Input
                        label={t('catalog.editor.variantName', { n: i + 1 })}
                        value={v.name}
                        onChange={(e) => setVariant(v.key, { name: e.target.value })}
                        error={errors[`variants.${i}.name`]}
                        maxLength={40}
                        autoComplete="off"
                      />
                    </div>
                    <div className="min-w-0 flex-1 basis-40">
                      <Input
                        label={t('catalog.editor.variantDelta', { n: i + 1 })}
                        hint={total ? t('catalog.editor.variantTotal', { total }) : undefined}
                        value={v.delta}
                        onChange={(e) => setVariant(v.key, { delta: e.target.value })}
                        error={errors[`variants.${i}.delta`]}
                        autoComplete="off"
                      />
                    </div>
                    <Button
                      variant="ghost"
                      icon
                      className="mt-6"
                      aria-label={t('catalog.editor.removeVariant', { n: i + 1 })}
                      onClick={() => setForm((f) => ({ ...f, variants: f.variants.filter((x) => x.key !== v.key) }))}
                    >
                      <Trash2 aria-hidden="true" className="size-5" />
                    </Button>
                  </Card>
                );
              })}
              <Button variant="secondary" disabled={form.variants.length >= MAX_VARIANTS} onClick={() => setForm((f) => ({ ...f, variants: [...f.variants, blankVariant()] }))}>
                <Plus aria-hidden="true" className="size-5" />
                {t('catalog.editor.addVariant')}
              </Button>
            </fieldset>
          </SoftCard>
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
          <Link to="/admin/menu" className={buttonClass({ variant: 'secondary' })}>
            {t('common.cancel')}
          </Link>
          <Button type="submit" loading={save.isPending} disabled={!online || uploading || noCategories}>
            {t('catalog.editor.save')}
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        tone="danger"
        title={t('common.unsavedTitle')}
        body={t('common.unsavedBody')}
        confirmLabel={t('common.leave')}
        cancelLabel={t('common.stay')}
        onConfirm={() => blocker.proceed?.()}
        onCancel={() => blocker.reset?.()}
      />
    </>
  );
}

/** A2 /admin/menu/items/:id  (`new` creates). */
export default function ItemEditorPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const [search] = useSearchParams();
  const role = useAuthStore((s) => s.user?.role);
  const isNew = id === 'new';
  const categories = useCategories();
  const item = useMenuItem(id, !isNew);
  const title = t(isNew ? 'catalog.editor.newTitle' : 'catalog.editor.editTitle');

  useEffect(() => {
    if (item.error && errorCode(item.error) === 'NOT_FOUND') toast.error(errorMessage(t, item.error));
  }, [item.error, t]);

  // 02 §2.4: a missing record sends staff to their home (and never says whether it exists elsewhere).
  if (item.error && errorCode(item.error) === 'NOT_FOUND') return <Navigate to={HOME_BY_ROLE[role] ?? '/admin'} replace />;

  const back = <BackLink to="/admin/menu">{t('catalog.editor.back')}</BackLink>;
  const failure = categories.error ?? item.error;
  const ready = categories.data && (isNew || item.data);

  if (!ready && !failure) {
    return (
      <section>
        {back}
        <PageHeader title={title} />
        <EditorSkeleton />
      </section>
    );
  }
  if (!ready) {
    return (
      <section>
        {back}
        <PageHeader title={title} />
        <EmptyState
          title={errorMessage(t, failure)}
          action={
            <Button
              onClick={() => {
                categories.refetch();
                if (!isNew) item.refetch();
              }}
            >
              {t('common.retry')}
            </Button>
          }
        />
      </section>
    );
  }
  return (
    <section>
      {back}
        <PageHeader title={title} />
      {/* key: a different item (or "new") starts a fresh form instead of inheriting the previous one's state */}
      <ItemForm key={isNew ? 'new' : item.data.id} item={isNew ? null : item.data} categories={categories.data} defaultCategoryId={search.get('categoryId') ?? ''} />
    </section>
  );
}
