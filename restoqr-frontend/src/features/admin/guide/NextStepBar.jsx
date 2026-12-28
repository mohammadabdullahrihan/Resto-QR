import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, buttonClass } from '../../../components/ui/index.js';

/**
 * The slim "next step" bar on every admin page while the owner's checklist is incomplete and not closed (docs/02 A12): the next undone step, a link to the page
 * where it is done, and a close button. It is a polite live region ONLY when the step changes (the sentence is empty until the first change, so a new page never
 * makes a screen reader read it out again). `step` is the next undone step, `progress` the text "2/5 done".
 */
export default function NextStepBar({ step, doneCount, total, onDismiss }) {
  const { t } = useTranslation();
  const title = t(`guide.steps.${step.id}.title`);
  // "Storing information from previous renders": when the next step is a different one, remember it and write the announcement.
  const [seen, setSeen] = useState(step.id);
  const [announce, setAnnounce] = useState('');
  if (seen !== step.id) {
    setSeen(step.id);
    setAnnounce(t('guide.bar.announce', { title }));
  }

  return (
    <div data-guide-bar role="region" aria-label={t('guide.bar.label')} className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-brand-edge bg-brand-soft px-4 py-1.5">
      <p className="min-w-56 flex-1 py-1 text-base text-text">
        <span className="font-bold text-brand-soft-fg">{t('guide.bar.label')}</span>
        <span aria-hidden="true" className="mx-2 text-text-3">
          ·
        </span>
        {title}
        <span className="ml-2 text-sm tabular-nums text-text-2">{t('guide.bar.progress', { done: doneCount, total })}</span>
      </p>
      <div className="flex items-center gap-1">
        <Link to={step.to} className={buttonClass({ variant: 'primary' })}>
          {t('guide.bar.open')}
        </Link>
        <Button variant="ghost" onClick={onDismiss}>
          {t('guide.bar.dismiss')}
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>
    </div>
  );
}
