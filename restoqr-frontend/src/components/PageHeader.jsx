import { useEffect } from 'react';
import IconTile from './ui/IconTile.jsx';

const SUFFIX = ' · RestoQR';

// Title row for staff/admin pages: title on the left, page actions on the right (wraps on phones).
// Optional `icon` (a lucide component) draws a brand tile before the title. `title` also becomes document.title ("<title> · RestoQR") so tab/history/screen-reader page names
// change with the screen. Pass a string title; for a node title, pass `documentTitle` as well.
export default function PageHeader({ title, actions, subtitle, documentTitle, icon }) {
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
    <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-3">
      {icon && <IconTile icon={icon} size="lg" />}
      <div className="min-w-48 flex-1">
        <h1 className="type-title text-text">{title}</h1>
        {subtitle && <p className="type-meta">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
