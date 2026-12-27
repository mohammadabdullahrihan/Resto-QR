import { useTranslation } from 'react-i18next';
import { KeyRound, Mail } from 'lucide-react';
import SoftCard from '../../../components/staff/SoftCard.jsx';
import { Avatar, Badge } from '../../../components/ui/index.js';
import { formatDateTime } from '../../../lib/format.js';
import { useView } from './api.js';
import { Nothing, Pane } from './shared.jsx';

const ROLE_TONE = { owner: 'brand', manager: 'violet', cashier: 'teal', waiter: 'info', kitchen: 'warning' };
const PIN_ROLES = new Set(['waiter', 'kitchen']); // these two sign in with a PIN, the rest with an email

/** Who works there: name, role, how they sign in, whether the account is active and when they last did. */
export default function StaffTab({ id }) {
  const { t } = useTranslation();
  const query = useView(id, 'staff');
  return (
    <Pane query={query}>
      {({ items }) =>
        items.length === 0 ? (
          <Nothing art="staff" title={t('super.view.staff.empty')} />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((u) => (
              <li key={u.id}>
                <SoftCard lift className="h-full" innerClassName="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={u.name} size="md" tone={ROLE_TONE[u.role]} />
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words text-lg font-bold text-text">{u.name}</h3>
                      <Badge tone={ROLE_TONE[u.role] ?? 'neutral'}>{t(`roles.${u.role}`)}</Badge>
                    </div>
                    <Badge tone={u.isActive ? 'success' : 'neutral'} dot>
                      {t(u.isActive ? 'ops.staff.active' : 'ops.staff.inactive')}
                    </Badge>
                  </div>
                  <div className="mt-auto space-y-1 rounded-xl bg-surface-2 p-3 text-sm text-text-2">
                    <p className="flex items-center gap-2">
                      {PIN_ROLES.has(u.role) ? <KeyRound aria-hidden="true" className="size-4 shrink-0" /> : <Mail aria-hidden="true" className="size-4 shrink-0" />}
                      <span dir="ltr" className="min-w-0 break-all">
                        {PIN_ROLES.has(u.role) ? t('super.view.staff.pinLogin') : (u.email ?? t('super.detail.none'))}
                      </span>
                    </p>
                    <p>{u.lastLoginAt ? t('ops.staff.lastLoginAt', { when: formatDateTime(u.lastLoginAt) }) : t('ops.staff.neverLoggedIn')}</p>
                  </div>
                </SoftCard>
              </li>
            ))}
          </ul>
        )
      }
    </Pane>
  );
}
