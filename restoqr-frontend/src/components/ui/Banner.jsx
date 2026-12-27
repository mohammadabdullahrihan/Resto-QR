import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { cx } from './cx.js';

// [card, icon colour, icon]. The icon sits in a round white tile (surface) so it reads at a glance; the pair surface/<tone> is contrast-checked.
const TONES = {
  info: ['border-info/30 bg-info-bg', 'text-info', Info],
  warning: ['border-warning/30 bg-warning-bg', 'text-warning', AlertTriangle],
  danger: ['border-danger/30 bg-danger-bg', 'text-danger', AlertCircle],
  success: ['border-success/30 bg-success-bg', 'text-success', CheckCircle2],
};

/** Inline message (03 §7.9): tinted rounded card, a round icon tile + text. Danger announces as an alert. */
export default function Banner({ tone = 'info', children, action, className }) {
  const [classes, iconColour, Icon] = TONES[tone];
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'} className={cx('flex items-start gap-3 rounded-2xl border p-3 motion-safe:animate-fade-in', classes, className)}>
      <span aria-hidden="true" className={cx('flex size-8 shrink-0 items-center justify-center rounded-full bg-surface elevate-sm', iconColour)}>
        <Icon className="size-5" />
      </span>
      <div className="min-w-0 flex-1 self-center text-base text-text">{children}</div>
      {action}
    </div>
  );
}
