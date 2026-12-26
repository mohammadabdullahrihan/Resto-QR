import { ChefHat, ClipboardCheck, LayoutDashboard, QrCode, Receipt } from 'lucide-react';
import { cx } from '../../components/ui/index.js';

const ICONS = { customer: QrCode, waiter: ClipboardCheck, kitchen: ChefHat, cashier: Receipt, owner: LayoutDashboard };

/** A round brand-tint badge with the role's glyph. Decorative: the role's name is written next to it. */
export default function RoleBadge({ role, className }) {
  const Icon = ICONS[role];
  return (
    <span aria-hidden="true" className={cx('inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-soft-fg', className)}>
      <Icon className="size-6" strokeWidth={1.75} />
    </span>
  );
}
