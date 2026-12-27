import { useEffect } from 'react';
import { cx } from './ui/cx.js';

const SUFFIX = ' · RestoQR';

// Title row for staff/admin pages: a noun title (24 px) on the left, page actions on the right (wraps on phones), no icon tile and
// no hero treatment. `title` also becomes document.title ("<title> · RestoQR") so tab/history/screen-reader page names
// change with the screen. Pass a string title; for a node title, pass `documentTitle` as well. `icon` is accepted for old
// callers and ignored.
export default function PageHeader({ title, actions, subtitle, documentTitle, className }) {
  const text = documentTitle ?? (typeof title === 'string' ? title : null);
  useEffect(() => {
    if (!text) return undefined;
    const previous = document.title;
    document.title = text + SUFFIX;
    return () => {
      document.title = previous;
    };
  }, [text]);
  return (
    <div className={cx(className ?? 'mb-6', 'flex flex-wrap items-center gap-x-4 gap-y-3')}>
      <div className="min-w-48 flex-1">
        <h1 className="type-title text-text">{title}</h1>
        {subtitle && <p className="type-meta">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
