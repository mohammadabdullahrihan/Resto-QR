import { useId } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, toast } from './ui/index.js';
import { useSoundUnlock, useStaffSound } from '../lib/staffSound.js';
import StaffPushToggle from './StaffPushToggle.jsx';

/**
 * The "turn sound on" control of a staff screen (waiter, kitchen, cashier). `role` picks the remembered flag, the tone and
 * the strings (`<role>.sound.enable|disable|failed|on|off|blocked`). Audio can only start from a user gesture, so
 * the alert is silent until this is pressed; the choice is remembered. The line under the button always says the
 * state in words, and when sound is wanted but the browser has not allowed it yet it says what to do (tap once).
 * Also installs the "first tap unlocks it again after a reload" listener, so mounting the toggle is enough.
 */
export default function StaffSoundToggle({ role, size = 'lg' }) {
  const { t } = useTranslation();
  const hintId = useId();
  const enabled = useStaffSound((s) => s.prefs[role]);
  const unlocked = useStaffSound((s) => s.unlocked);
  useSoundUnlock(role);
  const active = enabled && unlocked;

  async function turnOn() {
    if (!(await useStaffSound.getState().enable(role))) toast.error(t(`${role}.sound.failed`));
  }
  const turnOff = () => useStaffSound.getState().disable(role);

  const icon = size === 'kds' ? 'size-6' : 'size-5';
  const hint = active ? 'on' : enabled ? 'blocked' : 'off';
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" size={size} aria-describedby={hintId} onClick={active ? turnOff : turnOn}>
        {active ? <Volume2 aria-hidden="true" className={icon} /> : <VolumeX aria-hidden="true" className={icon} />}
        {t(`${role}.sound.${active ? 'disable' : 'enable'}`)}
      </Button>
      <p id={hintId} data-testid="sound-hint" className="max-w-xs text-right text-sm text-text-2">
        {t(`${role}.sound.${hint}`)}
      </p>
      <StaffPushToggle role={role} size={size} />
    </div>
  );
}
