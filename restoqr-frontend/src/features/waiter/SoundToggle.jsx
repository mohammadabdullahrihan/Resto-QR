import { Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, toast } from '../../components/ui/index.js';
import { useSoundStore } from '../../lib/waiterSound.js';

/**
 * The "enable sound" control. Audio can only start from a user gesture, so the chime is silent until this is pressed;
 * the choice is remembered, and after a reload the first tap anywhere unlocks it again (WaiterLayout).
 */
export default function SoundToggle() {
  const { t } = useTranslation();
  const active = useSoundStore((s) => s.enabled && s.unlocked);
  const { enable, disable } = useSoundStore.getState();

  async function turnOn() {
    if (!(await enable())) toast.error(t('waiter.sound.failed'));
  }

  return (
    <Button variant="secondary" size="lg" onClick={active ? disable : turnOn}>
      {active ? <Volume2 aria-hidden="true" className="size-5" /> : <VolumeX aria-hidden="true" className="size-5" />}
      {active ? t('waiter.sound.disable') : t('waiter.sound.enable')}
    </Button>
  );
}
