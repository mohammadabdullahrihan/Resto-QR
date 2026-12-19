import { useTranslation } from 'react-i18next';
import { setLanguage } from '../i18n/index.js';
import { Button } from './ui/index.js';

export default function LanguageToggle() {
  const { t, i18n } = useTranslation();
  return (
    <Button variant="ghost" onClick={() => setLanguage(i18n.language === 'bn' ? 'en' : 'bn')}>
      {t('common.language')}
    </Button>
  );
}
