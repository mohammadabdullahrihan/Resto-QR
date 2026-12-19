import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, cx, Sheet, Textarea } from '../../components/ui/index.js';
import { REJECT_REASONS } from './orderUtils.js';

/** docs/02 §4.3 W2: pick a reason (required) and add an optional note. Mount it only while it is open. */
export default function RejectDialog({ onClose, onSubmit, busy }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');

  return (
    <Sheet
      open
      onClose={onClose}
      variant="dialog"
      title={t('waiter.reject.title')}
      dirty={!!reason || !!note}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" disabled={!reason} loading={busy} onClick={() => onSubmit(reason, note.trim() || undefined)}>
            {t('waiter.reject.submit')}
          </Button>
        </>
      }
    >
      <fieldset>
        <legend className="mb-2 text-base font-medium">{t('waiter.reject.reason')}</legend>
        <div className="space-y-2">
          {REJECT_REASONS.map((code) => (
            <label
              key={code}
              className={cx(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-3',
                reason === code ? 'border-2 border-primary bg-surface-2' : 'border-border-strong bg-surface hover:bg-surface-2',
              )}
            >
              <input type="radio" name="reject-reason" value={code} checked={reason === code} onChange={() => setReason(code)} className="size-5 accent-primary" />
              <span className="text-base">{t(`waiter.reject.reasons.${code}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-4">
        <Textarea label={t('waiter.reject.note')} hint={t('common.optional')} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </Sheet>
  );
}
