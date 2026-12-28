/**
 * The chat button's picture: one speech bubble with two lines of text in it, drawn in the app's own flat SVG language (a filled shape in
 * `currentColor`, the lines cut out in the button's fill). No sparkle, no face. The 3D icon set has no chat bubble, so this is drawn here.
 * Decorative: the button carries the name.
 */
export default function ChatMark({ className }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className={className}>
      <path fill="currentColor" d="M6.5 3h11A3.5 3.5 0 0 1 21 6.5v7a3.5 3.5 0 0 1-3.5 3.5H12l-4.1 3.6c-.6.5-1.4.1-1.4-.7V17h0A3.5 3.5 0 0 1 3 13.5v-7A3.5 3.5 0 0 1 6.5 3Z" />
      <rect x="7" y="7.2" width="10" height="1.8" rx="0.9" className="fill-primary" />
      <rect x="7" y="10.8" width="6.4" height="1.8" rx="0.9" className="fill-primary" />
    </svg>
  );
}
