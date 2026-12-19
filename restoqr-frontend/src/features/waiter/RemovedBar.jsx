import { useTranslation } from 'react-i18next';
import { Banner, Button } from '../../components/ui/index.js';

/** The inline "undo" next to a list after a line was removed (the toast disappears after a few seconds, this stays ~8 s). */
export default function RemovedBar({ pending, onUndo, className }) {
  const { t } = useTranslation();
  if (!pending) return null;
  return (
    <Banner
      tone="info"
      className={className}
      action={
        <Button variant="secondary" data-undo="" onClick={onUndo}>
          {t('common.undo')}
        </Button>
      }
    >
      {t('waiter.review.undoBar', { name: pending.name })}
    </Banner>
  );
}
