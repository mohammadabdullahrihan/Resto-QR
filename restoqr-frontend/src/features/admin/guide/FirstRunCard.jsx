import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Button, buttonClass, cx } from '../../../components/ui/index.js';
import { useGuideProgress } from './useGuideProgress.js';

function Marker({ step, number, isNext }) {
  if (step.done) {
    return (
      <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-success-bg text-success">
        <Check className="size-5" />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cx(
        'flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums',
        isNext ? 'bg-primary text-primary-text' : 'border border-border-strong text-text-2',
      )}
    >
      {number}
    </span>
  );
}

/**
 * The first-run guide on the owner's dashboard (docs/02 A12, D77): a progress meter and the five first steps. Each step has a title, one plain sentence and a
 * button to the page where it is done. The menu, tables, staff and order steps tick themselves from data the app already loads; printing the QR sheet cannot be
 * known, so the owner ticks that one. Done steps are quiet, the next one is marked, and when all five are done it shrinks to one calm line. Hidden until the data is
 * in (it never guesses), and when the owner has closed it.
 */
export default function FirstRunCard() {
  const { t } = useTranslation();
  const guide = useGuideProgress();
  if (!guide.showCard) return null;
  const { steps, doneCount, total, complete, next } = guide;
  const progress = t('guide.firstRun.progress', { done: doneCount, total });

  return (
    <SoftCard as="section" elevate="lg" aria-labelledby="guide-card-title" innerClassName="p-4 md:p-6">
      <div className="flex items-center justify-between gap-4">
        <h2 id="guide-card-title" className="type-title text-text">
          {t('guide.firstRun.title')}
        </h2>
        <Button variant="ghost" onClick={guide.dismiss}>
          {t('guide.firstRun.dismiss')}
        </Button>
      </div>
      {!complete && <p className="w-readable text-base text-text-2">{t('guide.firstRun.lead')}</p>}

      <div className="mt-4 flex items-center gap-4">
        <div role="progressbar" aria-label={t('guide.firstRun.meter')} aria-valuemin={0} aria-valuemax={total} aria-valuenow={doneCount} aria-valuetext={progress} className="flex flex-1 gap-1.5">
          {steps.map((s) => (
            <span key={s.id} className={cx('h-2 flex-1 rounded-full', s.done ? 'bg-primary' : 'bg-border')} />
          ))}
        </div>
        <p className="shrink-0 text-base font-medium tabular-nums text-text">{progress}</p>
      </div>

      {complete ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p role="status" className="flex min-w-0 flex-1 items-center gap-2 text-lg text-text">
            <Check aria-hidden="true" className="size-5 shrink-0 text-success" />
            {t('guide.firstRun.allDone')}
          </p>
          <Link to="/admin/guide" className={buttonClass({ variant: 'secondary' })}>
            {t('guide.firstRun.readGuide')}
          </Link>
        </div>
      ) : (
        <>
          <ol aria-label={t('guide.firstRun.list')} className="mt-3 divide-y divide-border-soft">
            {steps.map((s, i) => {
              const isNext = next?.id === s.id;
              return (
                <li key={s.id} className={cx('flex flex-wrap items-center gap-x-4 gap-y-3 py-3', isNext && '-mx-3 rounded-2xl bg-brand-soft px-3')}>
                  <div className="flex min-w-60 flex-1 gap-3">
                    <Marker step={s} number={i + 1} isNext={isNext} />
                    <div className="min-w-0">
                      <p className={cx('text-base font-medium', s.done ? 'text-text-2' : 'text-text')}>
                        {t(`guide.steps.${s.id}.title`)}
                        <span className="sr-only"> ({t(s.done ? 'guide.firstRun.done' : isNext ? 'guide.firstRun.next' : 'guide.firstRun.todo')})</span>
                      </p>
                      {!s.done && <p className="text-sm text-text-2">{t(`guide.steps.${s.id}.text`)}</p>}
                      {s.id === 'qr' && !s.done && <p className="mt-1 text-sm text-text-2">{t('guide.firstRun.qrTickHint')}</p>}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={s.to} className={buttonClass({ variant: s.done ? 'ghost' : isNext ? 'primary' : 'secondary' })}>
                      {t(`guide.steps.${s.id}.action`)}
                    </Link>
                    {s.id === 'qr' && (
                      <Button variant={s.done ? 'soft' : 'secondary'} aria-pressed={s.done} onClick={guide.toggleQr}>
                        <Check aria-hidden="true" className="size-5" />
                        {t('guide.firstRun.qrTick')}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-2">
            <Link to="/admin/guide" className="inline-flex min-h-11 items-center rounded-lg font-medium text-text underline underline-offset-4 hover:text-primary">
              {t('guide.firstRun.readGuide')}
            </Link>
            <span>{t('guide.firstRun.dismissHint')}</span>
          </p>
        </>
      )}
    </SoftCard>
  );
}
