import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Utensils } from 'lucide-react';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Badge, PriceTag, SectionHeader } from '../../../components/ui/index.js';
import { localName } from '../../../lib/format.js';
import Thumb from '../../admin/catalog/Thumb.jsx';
import { useView } from './api.js';
import { Filters, Nothing, Pane } from './shared.jsx';

function ItemCard({ item, lng }) {
  const { t } = useTranslation();
  const off = !item.isAvailable;
  return (
    <SoftCard lift innerClassName="flex h-full flex-col gap-3 p-3">
      <Thumb image={item.image} size={480} tinted alt="" className="aspect-4/3 w-full rounded-xl" fallback={<Utensils aria-hidden="true" className="size-12 opacity-60" />} />
      <div className="flex min-w-0 flex-1 flex-col gap-2 px-1 pb-1">
        <h3 className="break-words text-lg font-bold leading-snug text-text">{localName(item, lng)}</h3>
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <PriceTag paisa={item.price} size="sm" />
          {off && <Badge tone="danger">{t('super.view.menu.soldOut')}</Badge>}
          {!item.isActive && <Badge tone="neutral">{t('super.view.menu.hidden')}</Badge>}
          {item.variants.length > 0 && <Badge tone="info">{t('super.view.menu.variants', { count: item.variants.length })}</Badge>}
        </div>
      </div>
    </SoftCard>
  );
}

/** The restaurant's menu as its owner keeps it: categories as filters, every dish with its photo, price and state. */
export default function MenuTab({ id }) {
  const { t, i18n } = useTranslation();
  const [cat, setCat] = useState('all');
  const query = useView(id, 'menu');
  return (
    <Pane query={query} rows={6} shape="photos">
      {({ categories, items }) => {
        if (!items.length) return <Nothing art="menu" title={t('super.view.menu.empty')} />;
        const countOf = (c) => items.filter((i) => i.categoryId === c.id).length;
        const shown = categories.filter((c) => (cat === 'all' || cat === c.id) && countOf(c) > 0);
        const loose = items.filter((i) => !categories.some((c) => c.id === i.categoryId));
        return (
          <>
            <Filters
              label={t('super.view.menu.filter')}
              value={cat}
              onChange={setCat}
              options={[['all', t('super.view.all'), items.length], ...categories.filter((c) => countOf(c) > 0).map((c) => [c.id, localName(c, i18n.language), countOf(c)])]}
            />
            <div className="space-y-8">
              {shown.map((c) => (
                <section key={c.id} aria-label={localName(c, i18n.language)}>
                  <SectionHeader title={localName(c, i18n.language)} subtitle={t('super.view.menu.count', { count: countOf(c) })} />
                  <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {items
                      .filter((i) => i.categoryId === c.id)
                      .map((i) => (
                        <li key={i.id}>
                          <ItemCard item={i} lng={i18n.language} />
                        </li>
                      ))}
                  </ul>
                </section>
              ))}
              {cat === 'all' && loose.length > 0 && (
                <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {loose.map((i) => (
                    <li key={i.id}>
                      <ItemCard item={i} lng={i18n.language} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        );
      }}
    </Pane>
  );
}
