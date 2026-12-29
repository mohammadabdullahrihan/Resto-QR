import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Money, PriceTag, Sheet, Stepper, Textarea } from '../../components/ui/index.js';
import { LIMITS } from '../../lib/pricing.js';
import { DishIcon } from './icons.jsx';
import { descriptionLang, localDescription, localName, nameLang, onPhoto, thumbUrl } from './util.js';

/**
 * C2: the item sheet (lazy chunk: it is only needed after the first tap). Image, description, variant radios,
 * quantity, note (<= 120 chars) and "add to cart". Prices shown are the menu's; the server prices the order.
 */
export default function ItemSheet({ item, canOrder, onAdd, onClose }) {
  const { t, i18n } = useTranslation();
  const groupId = useId();
  const [variantId, setVariantId] = useState(item.variants[0]?.id ?? null);
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const name = localName(item, i18n.language);
  const description = localDescription(item);
  const variant = item.variants.find((v) => v.id === variantId) ?? null;
  const unit = item.price + (variant?.priceDelta ?? 0);
  const blocked = !item.isAvailable || !canOrder;

  return (
    <Sheet
      open
      exit
      onClose={onClose}
      title={<span lang={nameLang(item, i18n.language)}>{name}</span>}
      footer={
        <Button size="lg" className="w-full" disabled={blocked || unit < 1} onClick={() => onAdd({ menuItemId: item.id, variantId, qty, note, name: item.nameBn })}>
          {t('customer.item.add')} · <Money paisa={unit * qty} />
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="photo-wait relative aspect-4/3 w-full overflow-hidden rounded-3xl border-4 border-surface bg-brand-soft elevate-soft">
          {item.image ? (
            <img
              src={thumbUrl(item.image.url, 800, 600)}
              alt={name}
              width={item.image.width ?? 800}
              height={item.image.height ?? 600}
              decoding="async"
              onLoad={onPhoto}
              onError={onPhoto}
              className={`size-full object-cover ${item.isAvailable ? '' : 'dish-dim'}`}
            />
          ) : (
            <div aria-hidden="true" className="flex size-full items-center justify-center text-brand-soft-fg">
              <DishIcon className="size-16" />
            </div>
          )}
          {!item.isAvailable && <span className="absolute left-3 top-3 rounded-full bg-danger-bg px-3 text-sm font-medium text-danger">{t('customer.menu.soldOut')}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <PriceTag paisa={unit} tone="brand" size="xl" />
          {item.tags.slice(0, 3).map((tag) => (
            <span key={tag} className="rounded-full bg-brand-soft px-3 text-sm font-medium text-brand-soft-fg ring-1 ring-brand-edge">
              {tag}
            </span>
          ))}
        </div>
        {description && (
          <p lang={descriptionLang(i18n.language)} className="break-words text-text-2">
            {description}
          </p>
        )}
        {item.allergens?.length > 0 && (
          <Banner tone="warning">{t('customer.item.allergens', { list: item.allergens.map((a) => t(`common.allergen.${a}`)).join(t('customer.item.listJoin')) })}</Banner>
        )}
        {!item.isAvailable && <Banner tone="warning">{t('customer.item.soldOutNote')}</Banner>}
        {item.isAvailable && !canOrder && <Banner tone="warning">{t('customer.item.cannotOrder')}</Banner>}

        {item.variants.length > 0 && (
          <fieldset>
            <legend className="mb-2 type-label">{t('customer.item.variant')}</legend>
            <div className="space-y-2">
              {item.variants.map((v) => (
                <label
                  key={v.id}
                  className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-border bg-surface px-4 transition-ui hover:border-border-strong has-checked:border-primary has-checked:bg-brand-soft has-checked:ring-2 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
                >
                  <input type="radio" name={groupId} value={v.id} checked={variantId === v.id} onChange={() => setVariantId(v.id)} className="size-5 accent-primary" />
                  <span className="flex-1 text-base font-medium">{v.name}</span>
                  <Money paisa={item.price + v.priceDelta} className="text-base font-bold" />
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-2 p-3">
          <span className="type-label">{t('common.quantity')}</span>
          <Stepper value={qty} onChange={setQty} min={1} max={LIMITS.maxQty} />
        </div>

        <Textarea label={t('customer.item.note')} hint={t('customer.item.noteHint')} rows={2} maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Sheet>
  );
}
