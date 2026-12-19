import { useTranslation } from 'react-i18next';
import { Button } from './ui/index.js';

export default function LanguageToggle() {
  const { t, i18n } = useTranslation();
  return (
    <Button variant="ghost" onClick={() => i18n.changeLanguage(i18n.language === 'bn' ? 'en' : 'bn')}>
      {t('common.language')}
    </Button>
  );
}
