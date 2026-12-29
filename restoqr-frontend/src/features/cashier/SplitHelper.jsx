import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Minus, Plus, Users } from 'lucide-react';
import { Button, Money } from '../../components/ui/index.js';
import { MAX_PEOPLE, splitShares } from './split.js';

/**
 * "Split between N people": how much each one hands over (D97). A calculator for the cashier to say aloud: the payment is
 * still recorded once, for the whole bill, and the words under it say so. Closed until asked for.
 */
export default function SplitHelper({ total }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState(2);
  const shares = splitShares(total, people);

  if (!open) {
    return (
      <Button variant="soft" size="lg" className="w-full sm:w-auto" onClick={() => setOpen(true)}>
        <Users aria-hidden="true" className="size-5" />
        {t('cashier.split.open')}
      </Button>
    );
  }
  return (
    <section aria-labelledby="split-title" className="space-y-3 rounded-2xl border border-border bg-surface-2 p-4 motion-safe:animate-fade-in">
      <div className="flex items-center justify-between gap-2">
        <h3 id="split-title" className="type-label text-text">
          {t('cashier.split.title')}
        </h3>
        <Button variant="ghost" size="md" onClick={() => setOpen(false)}>
          {t('cashier.split.close')}
        </Button>
      </div>
      <div className="flex items-center gap-3">
        <span className="text-text-2">{t('cashier.split.people')}</span>
        <Button variant="secondary" size="lg" aria-label={t('cashier.split.fewer')} disabled={people <= 1} onClick={() => setPeople((n) => n - 1)}>
          <Minus aria-hidden="true" className="size-5" />
        </Button>
        <output aria-live="polite" className="min-w-8 text-center type-heading tabular-nums">
          {people}
        </output>
        <Button variant="secondary" size="lg" aria-label={t('cashier.split.more')} disabled={people >= MAX_PEOPLE} onClick={() => setPeople((n) => n + 1)}>
          <Plus aria-hidden="true" className="size-5" />
        </Button>
      </div>
      <ul className="space-y-1" aria-label={t('cashier.split.each')}>
        {shares.map((s) => (
          <li key={s.paisa} className="flex items-baseline justify-between gap-2 rounded-xl bg-surface px-3 py-2">
            <span className="text-text-2">{shares.length > 1 ? t('cashier.split.persons', { count: s.count }) : t('cashier.split.each')}</span>
            <Money paisa={s.paisa} className="text-xl font-bold" />
          </li>
        ))}
      </ul>
      <p className="text-sm text-text-2">{t('cashier.split.note')}</p>
    </section>
  );
}
