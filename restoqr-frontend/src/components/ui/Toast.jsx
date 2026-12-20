import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx.js';
import { useToastStore } from './toastStore.js';

const TONE = {
  success: ['bg-success-bg text-success', CheckCircle2],
  error: ['bg-danger-bg text-danger', AlertCircle],
  info: ['bg-info-bg text-info', Info],
};

const LIST = 'flex w-full flex-col items-center gap-2 sm:items-end';

function ToastItem({ item }) {
  const { t } = useTranslation();
  const dismiss = useToastStore((s) => s.dismiss);
  const hold = useToastStore((s) => s.hold);
  const release = useToastStore((s) => s.release);
  const [tone, Icon] = TONE[item.tone] ?? TONE.info;
  return (
    <div
      onPointerEnter={() => hold(item.id, 'pointer')}
      onPointerLeave={() => release(item.id, 'pointer')}
      onFocus={() => hold(item.id, 'focus')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) release(item.id, 'focus');
      }}
      className={cx('pointer-events-auto flex w-full max-w-sm animate-toast-in items-start gap-3 rounded-2xl border border-current/15 p-3 elevate-lg', tone)}
    >
      <Icon aria-hidden="true" className="mt-1 size-5 shrink-0" />
      <p className="flex-1 text-base text-text">{item.message}</p>
      {item.action && (
        <button
          type="button"
          className="min-h-11 staff:min-h-12 rounded-md px-2 text-base font-medium underline"
          onClick={() => {
            item.action.onClick?.();
            dismiss(item.id);
          }}
        >
          {item.action.label}
        </button>
      )}
      <button type="button" aria-label={t('common.dismiss')} className="inline-flex size-11 staff:size-12 items-center justify-center rounded-md text-text-2" onClick={() => dismiss(item.id)}>
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}

/**
 * Two live regions that stay mounted (a region added together with its text is often not announced):
 * `status`/polite for success and info, `alert` for errors. Individual toasts carry no role of their own.
 */
export function ToastViewport() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-toast flex flex-col items-center gap-2 p-4 pb-safe sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-0 sm:items-end">
      <div role="status" aria-live="polite" aria-atomic="false" className={LIST}>
        {toasts.filter((x) => x.tone !== 'error').map((item) => (
          <ToastItem key={item.id} item={item} />
        ))}
      </div>
      <div role="alert" aria-atomic="false" className={LIST}>
        {toasts.filter((x) => x.tone === 'error').map((item) => (
          <ToastItem key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}
