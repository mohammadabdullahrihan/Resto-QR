import { Inbox } from 'lucide-react';

/**
 * Icon + one-line explanation + the single next action (03 §7.12). The title is a heading: h2 by default,
 * `as="h1"` when the empty state is the whole page. `page` wraps it in <main> (use it where nothing else
 * provides the main landmark, e.g. the 404 route).
 */
export default function EmptyState({ icon: Icon = Inbox, title, body, action, as: Heading = 'h2', page = false }) {
  const content = (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <Icon aria-hidden="true" className="size-12 text-text-3" />
      <Heading className="text-lg font-medium text-text">{title}</Heading>
      {body && <p className="text-text-2">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
  return page ? <main id="main">{content}</main> : content;
}
