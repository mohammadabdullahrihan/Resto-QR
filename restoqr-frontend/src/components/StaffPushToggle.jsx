import { useId } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, toast } from './ui/index.js';
import { usePush } from '../lib/push.js';

/**
 * "Alerts on this phone" for a staff screen (D96), shown under the sound control. Hidden where the phone cannot do it or the
 * server has no keys. The line under the button always says the state in words; when the browser has blocked
 * notifications it says where to allow them. Strings are `<role>.push.*`, like the sound control's.
 */
export default function StaffPushToggle({ role, size = 'lg' }) {
  const { t } = useTranslation();
  const hintId = useId();
  const { state, busy, enable, disable } = usePush();
  if (state === 'unavailable') return null;

  async function turnOn() {
    const result = await enable();
    if (result === 'worker' || result === 'service') toast.error(t(`${role}.push.failed_${result}`));
    else if (result === 'server') toast.error(t(`${role}.push.failed`));
  }
  const on = state === 'on';
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" size={size} loading={busy} disabled={state === 'blocked'} aria-describedby={hintId} onClick={on ? disable : turnOn}>
        {on ? <Bell aria-hidden="true" className="size-5" /> : <BellOff aria-hidden="true" className="size-5" />}
        {t(`${role}.push.${on ? 'disable' : 'enable'}`)}
      </Button>
      <p id={hintId} data-testid="push-hint" className="max-w-xs text-right text-sm text-text-2">
        {t(`${role}.push.${state}`)}
      </p>
    </div>
  );
}
