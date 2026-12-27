import { Inbox } from 'lucide-react';
import { cx } from './cx.js';

/**
 * Icon (or illustration) + one-line explanation + the single next action (03 §7.12). The title is a heading: h2 by default,
 * `as="h1"` when the empty state is the whole page. `page` wraps it in <main> (use it where nothing else provides the main
 * landmark, e.g. the 404 route). `illustration` takes a node, usually `<Illustration name="receipt" />` from the kit (it is
 * decorative); without it the lucide `icon` sits in a soft brand disc. `boxed` draws a dashed card around it.
 */
export default function EmptyState({ icon: Icon = Inbox, illustration, title, body, action, as: Heading = 'h2', page = false, boxed = false, className }) {
  const content = (
    <div className={cx('flex flex-col items-center gap-2 px-4 py-12 text-center motion-safe:animate-fade-in', boxed && 'surface-flat border-dashed bg-surface/60', className)}>
      {illustration ? (
        <div aria-hidden="true" className="mb-2">{illustration}</div>
      ) : (
        <span aria-hidden="true" className="mb-2 flex size-16 items-center justify-center rounded-full bg-brand-soft text-primary ring-8 ring-brand-soft/50">
          <Icon className="size-8" />
        </span>
      )}
      <Heading className="type-subheading text-text">{title}</Heading>
      {body && <p className="max-w-sm text-text-2">{body}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
  return page ? <main id="main">{content}</main> : content;
}
