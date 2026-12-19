import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Money, Sheet, Stepper, Textarea } from '../../components/ui/index.js';
import { LIMITS } from '../../lib/pricing.js';
import { descriptionLang, localDescription, localName, nameLang, thumbUrl } from './util.js';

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
      onClose={onClose}
      title={<span lang={nameLang(item, i18n.language)}>{name}</span>}
      footer={
        <Button size="lg" className="w-full" disabled={blocked || unit < 1} onClick={() => onAdd({ menuItemId: item.id, variantId, qty, note, name: item.nameBn })}>
          {t('customer.item.add')} · <Money paisa={unit * qty} />
        </Button>
      }
    >
      <div className="space-y-4">
        {item.image && (
          <div className="aspect-4/3 w-full overflow-hidden rounded-lg bg-surface-2">
            <img src={thumbUrl(item.image.url, 800, 600)} alt={name} width={item.image.width ?? 800} height={item.image.height ?? 600} decoding="async" className="size-full object-cover" />
          </div>
        )}
        {description && (
          <p lang={descriptionLang(i18n.language)} className="break-words text-text-2">
            {description}
          </p>
        )}
        {!item.isAvailable && <Banner tone="warning">{t('customer.item.soldOutNote')}</Banner>}
        {item.isAvailable && !canOrder && <Banner tone="warning">{t('customer.item.cannotOrder')}</Banner>}

        {item.variants.length > 0 && (
          <fieldset>
            <legend className="mb-1 text-sm font-medium">{t('customer.item.variant')}</legend>
            <div className="space-y-2">
              {item.variants.map((v) => (
                <label key={v.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border-strong bg-surface px-3 has-checked:border-2 has-checked:border-primary">
                  <input type="radio" name={groupId} value={v.id} checked={variantId === v.id} onChange={() => setVariantId(v.id)} className="size-5 accent-primary" />
                  <span className="flex-1 text-base">{v.name}</span>
                  <Money paisa={item.price + v.priceDelta} className="text-base font-medium" />
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="flex items-center justify-between gap-3">
          <span className="text-base font-medium">{t('common.quantity')}</span>
          <Stepper value={qty} onChange={setQty} min={1} max={LIMITS.maxQty} />
        </div>

        <Textarea label={t('customer.item.note')} hint={t('customer.item.noteHint')} rows={2} maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Sheet>
  );
}
