import { useEffect } from 'react';

const SUFFIX = ' · RestoQR';

// Title row for staff/admin pages: title on the left, page actions on the right (wraps on phones).
// `title` also becomes document.title ("<title> · RestoQR") so tab/history/screen-reader page names
// change with the screen. Pass a string title; for a node title, pass `documentTitle` as well.
export default function PageHeader({ title, actions, subtitle, documentTitle }) {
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
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <div className="min-w-48 flex-1">
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="text-text-2">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
