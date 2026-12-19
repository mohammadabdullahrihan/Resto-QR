import { Inbox } from 'lucide-react';

/** Icon + one-line explanation + the single next action (03 §7.12). */
export default function EmptyState({ icon: Icon = Inbox, title, body, action }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <Icon aria-hidden="true" className="size-12 text-text-3" />
      <p className="text-lg font-medium text-text">{title}</p>
      {body && <p className="text-text-2">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
