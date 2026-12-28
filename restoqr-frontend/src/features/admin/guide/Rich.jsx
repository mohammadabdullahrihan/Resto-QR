// The guide's inline emphasis: **text** is a button, tab or screen name as it appears in the app, shown bold. Plain React, no HTML is ever parsed.
export default function Rich({ children }) {
  return String(children)
    .split('**')
    .map((part, i) =>
      i % 2 === 1 ? (
        <strong key={i} className="font-medium text-text">
          {part}
        </strong>
      ) : (
        part
      ),
    );
}
