import { useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronsUpDown } from 'lucide-react';
import { cx, Spinner, toast } from '../../components/ui/index.js';
import { useOnline } from '../../lib/syncQueue.js';
import { useSwitchOutlet } from './ops/api.js';
import { outletErrorMessage } from './ops/outletHelpers.js';

/**
 * The outlet menu of the admin sidebar (D71, A11): a button with the current outlet's name, and a menu of the group's outlets with the
 * current one ticked. A real menu button: Enter/Space/Down open it on the current outlet, Up/Down/Home/End move, Escape closes and gives
 * focus back to the button, Tab and a click outside close it. Choosing another outlet moves the account there (the switch hook replaces
 * the session, clears the cache and lands on /admin); meanwhile the button is disabled and shows progress, and a failure is a toast.
 * Shown by the layout only when the group has two or more outlets, so `outlets` always has at least two entries.
 */
export default function OutletSwitcher({ outlets, className }) {
  const { t } = useTranslation();
  const online = useOnline();
  const menuId = useId();
  const root = useRef(null);
  const trigger = useRef(null);
  const items = useRef([]);
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(null); // the outlet being moved to, for the progress line
  const switching = useSwitchOutlet();
  const current = outlets.find((o) => o.isCurrent) ?? outlets[0];
  const busy = switching.isPending;

  const focusItem = (i) => items.current[(i + outlets.length) % outlets.length]?.focus();
  const close = (back = true) => {
    setOpen(false);
    if (back) trigger.current?.focus();
  };

  // On open the current outlet is the one under the cursor.
  const focusCurrent = useEffectEvent(() => focusItem(Math.max(0, outlets.findIndex((o) => o.isCurrent))));
  useEffect(() => {
    if (open) focusCurrent();
  }, [open]);

  // After a failed switch the button is usable again: hand focus back to it (it was disabled, so it had lost it).
  useEffect(() => {
    if (switching.isError) trigger.current?.focus();
  }, [switching.isError]);

  // A click or tap outside the menu closes it (focus stays where the person put it).
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (!root.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  function choose(outlet) {
    if (outlet.isCurrent) return close();
    setOpen(false);
    setWanted(outlet);
    return switching.mutate(outlet.id, {
      onError: (err) => toast.error(outletErrorMessage(t, err)),
    });
  }

  function onTriggerKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
    }
  }

  function onMenuKey(e) {
    const at = items.current.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: outlets.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      focusItem(to);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    }
  }

  // Raised above the page only while the menu is open: at rest it must scroll UNDER the sticky staff header like everything else.
  return (
    <div ref={root} className={cx('relative', open && 'z-dropdown', className)}>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-busy={busy || undefined}
        disabled={busy || !online}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKey}
        className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border bg-surface px-3 py-2 text-left transition-ui hover:border-border-strong hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-caption text-text-2">{busy ? t('adminNav.switcher.switching') : t('adminNav.switcher.label')}</span>
          <span className="block truncate type-label text-text">{busy && wanted ? wanted.name : current.name}</span>
        </span>
        {busy ? <Spinner /> : <ChevronsUpDown aria-hidden="true" className="size-5 shrink-0 text-text-2" />}
      </button>

      {open && (
        <ul
          id={menuId}
          role="menu"
          aria-label={t('adminNav.switcher.menu')}
          onKeyDown={onMenuKey}
          className="absolute inset-x-0 top-full mt-2 space-y-0.5 rounded-2xl border border-border-soft bg-surface p-1.5 elevate-lg motion-safe:animate-pop-in"
        >
          {outlets.map((o, i) => (
            <li key={o.id} role="none">
              <button
                ref={(el) => {
                  items.current[i] = el;
                }}
                type="button"
                role="menuitemradio"
                aria-checked={o.isCurrent}
                tabIndex={-1}
                onClick={() => choose(o)}
                className={cx(
                  'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-ui hover:bg-surface-2 focus-visible:bg-surface-2',
                  o.isCurrent && 'bg-brand-soft hover:bg-brand-soft',
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate type-label text-text">{o.name}</span>
                  <span dir="ltr" className="block truncate text-caption text-text-2">
                    {o.slug}
                  </span>
                </span>
                {o.isCurrent && (
                  <>
                    <Check aria-hidden="true" className="size-5 shrink-0 text-brand-soft-fg" />
                    <span className="sr-only">{t('adminNav.switcher.current')}</span>
                  </>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
