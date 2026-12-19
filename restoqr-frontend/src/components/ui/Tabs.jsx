import { useRef } from 'react';
import { cx } from './cx.js';
import { tabId, panelId } from './tabIds.js';

/**
 * Segmented tabs (03 §7.5): role=tablist, roving tabindex, ←/→/Home/End to move.
 * `tabs` = [{ id, label, badge? }]. The caller renders the panel (give it role="tabpanel" and
 * aria-labelledby={tabId(id)}), or uses <TabPanel>.
 */
export default function Tabs({ tabs, value, onChange, label, className }) {
  const refs = useRef({});

  function onKeyDown(e, index) {
    const last = tabs.length - 1;
    const to = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onChange(tabs[to].id);
    refs.current[tabs[to].id]?.focus();
  }

  return (
    <div role="tablist" aria-label={label} className={cx('flex rounded-lg bg-surface-2 p-1', className)}>
      {tabs.map((tab, i) => {
        const selected = tab.id === value;
        return (
          <button
            key={tab.id}
            ref={(el) => (refs.current[tab.id] = el)}
            id={tabId(tab.id)}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId(tab.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cx(
              'flex min-h-11 flex-1 items-center justify-center gap-2 rounded-md px-3 text-base font-medium transition-colors duration-fast',
              selected ? 'bg-surface text-text elevate-sm' : 'text-text-2 hover:text-text',
            )}
          >
            {tab.label}
            {tab.badge ? (
              <span className="rounded-full bg-primary px-2 text-caption text-primary-text">{tab.badge}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({ id, children, className }) {
  return (
    <div role="tabpanel" id={panelId(id)} aria-labelledby={tabId(id)} tabIndex={0} className={className}>
      {children}
    </div>
  );
}
