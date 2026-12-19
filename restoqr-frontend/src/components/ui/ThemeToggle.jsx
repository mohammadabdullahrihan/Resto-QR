import { Monitor, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { setThemePref, useThemePref } from '../../lib/theme.js';
import Button from './Button.jsx';

const NEXT = { system: 'light', light: 'dark', dark: 'system' };
const ICON = { light: Sun, dark: Moon, system: Monitor };

/** One button that cycles light → dark → system and says which is active. */
export default function ThemeToggle() {
  const { t } = useTranslation();
  const pref = useThemePref();
  const Icon = ICON[pref];
  return (
    <Button variant="ghost" icon aria-label={`${t('theme.label')}: ${t(`theme.${pref}`)}`} onClick={() => setThemePref(NEXT[pref])}>
      <Icon aria-hidden="true" className="size-5" />
    </Button>
  );
}
