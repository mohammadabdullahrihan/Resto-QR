import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { cx } from './cx.js';

const TONES = {
  info: ['border-info bg-info-bg text-info', Info],
  warning: ['border-warning bg-warning-bg text-warning', AlertTriangle],
  danger: ['border-danger bg-danger-bg text-danger', AlertCircle],
  success: ['border-success bg-success-bg text-success', CheckCircle2],
};

/** Inline message (03 §7.9): tinted fill, 4px left border, icon + text. Danger announces as an alert. */
export default function Banner({ tone = 'info', children, action, className }) {
  const [classes, Icon] = TONES[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex items-start gap-3 rounded-xl border-l-4 p-3 shadow-sm', classes, className)}>
      <Icon aria-hidden="true" className="mt-1 size-5 shrink-0" />
      <div className="flex-1 text-base text-text">{children}</div>
      {action}
    </div>
  );
}
