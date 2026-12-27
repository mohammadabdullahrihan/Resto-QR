import { cx, Icon3D } from '../../components/ui/index.js';

const ART = { customer: 'qr', waiter: 'bell', kitchen: 'kitchen', cashier: 'cashier', owner: 'dashboard' };

/** A round brand-tint badge with the role's 3D icon. Decorative: the role's name is written next to it. */
export default function RoleBadge({ role, className }) {
  return (
    <span aria-hidden="true" className={cx('inline-flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-soft', className)}>
      <Icon3D name={ART[role]} size="fill" />
    </span>
  );
}
