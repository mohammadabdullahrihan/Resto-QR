import { Suspense, useState } from 'react';
import Area from './Area.jsx';
import { Delete } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApprovers } from './approverApi.js';
import { errorCode, errorMessage } from '../lib/errors.js';
import { Banner, Button, EmptyState, Select, Sheet, Skeleton, Textarea, cx } from './ui/index.js';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const MIN = 4;
const MAX = 6;

/**
 * "ম্যানেজার পিন": pick who approves, key in THEIR PIN on a masked keypad, submit. Used by the cashier
 * (X2) and the refund list (A5); the session user stays whoever is logged in on this device.
 * `onSubmit({ approverId, pin, note })` must throw the ApiError on failure: the modal maps it to a
 * message and clears the PIN after a wrong one. `noteRequired` for denials.
 */
export default function ApproverPinModal(props) {
  // Mounted only while open, so the PIN, note and error are gone the moment it closes.
  return props.open ? (
    <Suspense fallback={null}>
      <Area name="approver">
        <PinDialog {...props} />
      </Area>
    </Suspense>
  ) : null;
}

function PinDialog({ open, onClose, title, defaultApproverId, noteRequired = false, showNote = false, onSubmit, confirmLabel }) {
  const { t } = useTranslation();
  const approvers = useApprovers(open);
  const [approverId, setApproverId] = useState('');
  const [pin, setPin] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const list = approvers.data ?? [];
  const chosen = approverId || (list.find((a) => a.id === defaultApproverId) ?? list[0])?.id || '';
  const ready = chosen && pin.length >= MIN && (!noteRequired || note.trim());

  const press = (d) => setPin((p) => (p.length < MAX ? p + d : p));

  async function submit() {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ approverId: chosen, pin, ...(showNote || noteRequired ? { note: note.trim() || undefined } : {}) });
    } catch (err) {
      setError(errorMessage(t, err));
      if (['INVALID_CREDENTIALS', 'PIN_LOCKED'].includes(errorCode(err))) setPin('');
    } finally {
      setBusy(false);
    }
  }

  function onKeyDown(e) {
    if (/^\d$/.test(e.key) && e.target.tagName !== 'TEXTAREA') press(e.key);
    else if (e.key === 'Backspace' && e.target.tagName !== 'TEXTAREA') setPin((p) => p.slice(0, -1));
    else if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') submit();
  }

  const key = 'flex size-16 items-center justify-center rounded-lg border border-border-strong bg-surface text-2xl font-medium tabular-nums text-text transition-colors duration-fast hover:bg-surface-2 disabled:opacity-50';

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title ?? t('approver.title')}
      variant="dialog"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} disabled={!ready} onClick={submit}>
            {confirmLabel ?? t('common.confirm')}
          </Button>
        </>
      }
    >
      <div onKeyDown={onKeyDown} className="space-y-4">
        {approvers.isPending && <Skeleton className="h-12 w-full" />}
        {approvers.isError && (
          <Banner tone="danger" action={<Button variant="secondary" onClick={() => approvers.refetch()}>{t('common.retry')}</Button>}>
            {errorMessage(t, approvers.error)}
          </Banner>
        )}
        {approvers.isSuccess && !list.length && <EmptyState title={t('approver.none')} />}
        {list.length > 0 && (
          <>
            <Select label={t('approver.who')} value={chosen} onChange={(e) => setApproverId(e.target.value)} size="lg">
              {list.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {t(`roles.${a.role}`)}
                </option>
              ))}
            </Select>

            <div>
              <p className="mb-2 text-sm font-medium">{t('approver.pin')}</p>
              <div role="img" aria-label={t('approver.entered', { count: pin.length })} className="mb-3 flex h-12 items-center justify-center gap-3 rounded-md bg-surface-2">
                {Array.from({ length: MAX }, (_, i) => (
                  <span key={i} aria-hidden="true" className={cx('size-3 rounded-full', i < pin.length ? 'bg-text' : 'border border-border-strong')} />
                ))}
              </div>
              <div className="mx-auto grid w-fit grid-cols-3 gap-2">
                {KEYS.map((d) => (
                  <button key={d} type="button" className={key} onClick={() => press(d)}>
                    {d}
                  </button>
                ))}
                <span aria-hidden="true" />
                <button type="button" className={key} onClick={() => press('0')}>
                  0
                </button>
                <button type="button" className={key} aria-label={t('approver.erase')} onClick={() => setPin((p) => p.slice(0, -1))}>
                  <Delete aria-hidden="true" className="size-6" />
                </button>
              </div>
            </div>

            {(showNote || noteRequired) && <Textarea label={noteRequired ? t('approver.noteRequired') : t('approver.note')} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />}
            {error && <Banner tone="danger">{error}</Banner>}
          </>
        )}
      </div>
    </Sheet>
  );
}

