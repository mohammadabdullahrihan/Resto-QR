import { useTranslation } from 'react-i18next';

export default function CashierHome() {
  const { t } = useTranslation();
  return (
    <section className="mx-auto max-w-2xl p-4">
      <h1 className="text-2xl font-bold">{t('pages.cashier')}</h1>
      <p className="mt-2 text-stone-600">{t('pages.comingSoon')}</p>
    </section>
  );
}
