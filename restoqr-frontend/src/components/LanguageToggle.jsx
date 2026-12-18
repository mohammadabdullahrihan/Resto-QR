import { useTranslation } from 'react-i18next';

export default function LanguageToggle() {
  const { t, i18n } = useTranslation();
  return (
    <button
      type="button"
      onClick={() => i18n.changeLanguage(i18n.language === 'bn' ? 'en' : 'bn')}
      className="rounded-md px-2 py-1 text-sm text-stone-600 hover:bg-stone-200"
    >
      {t('common.language')}
    </button>
  );
}
