import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cx } from './cx.js';
import { useToastStore } from './toastStore.js';

const TONE = {
  success: ['bg-success-bg text-success', CheckCircle2],
  error: ['bg-danger-bg text-danger', AlertCircle],
  info: ['bg-info-bg text-info', Info],
};

export function ToastViewport() {
  const { t } = useTranslation();
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-toast flex flex-col items-center gap-2 p-4 pb-safe sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-0 sm:items-end">
      {toasts.map((item) => {
        const [tone, Icon] = TONE[item.tone] ?? TONE.info;
        return (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className={cx('pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-lg border border-border p-3 elevate-md', tone)}
          >
            <Icon aria-hidden="true" className="mt-1 size-5 shrink-0" />
            <p className="flex-1 text-base text-text">{item.message}</p>
            {item.action && (
              <button
                type="button"
                className="min-h-11 rounded-md px-2 text-base font-medium underline"
                onClick={() => {
                  item.action.onClick?.();
                  dismiss(item.id);
                }}
              >
                {item.action.label}
              </button>
            )}
            <button type="button" aria-label={t('common.dismiss')} className="inline-flex size-11 items-center justify-center rounded-md text-text-2" onClick={() => dismiss(item.id)}>
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
