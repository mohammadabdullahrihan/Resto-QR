import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

/** The tab title of a sign-in screen: "<page> · RestoQR" (a screen reader announces it on arrival), and the old one back when the screen goes. */
export default function useDocTitle(title) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!title) return undefined;
    const previous = document.title;
    document.title = `${title} · ${t('app.name')}`;
    return () => {
      document.title = previous;
    };
  }, [title, t]);
}
