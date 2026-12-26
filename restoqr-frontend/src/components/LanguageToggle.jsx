import { useTranslation } from 'react-i18next';
import { setLanguage } from '../i18n/index.js';
import { Button, toast } from './ui/index.js';

// The label is written in the language it switches TO, so `lang` names that language and a screen reader
// reads it in the right voice.
export default function LanguageToggle({ variant = 'ghost' }) {
  const { t, i18n } = useTranslation();
  const target = i18n.language === 'bn' ? 'en' : 'bn';
  return (
    <Button
      variant={variant}
      lang={target}
      onClick={async () => {
        if (!(await setLanguage(target))) toast.error(t('errors.NETWORK'));
      }}
    >
      {t('common.language')}
    </Button>
  );
}
