// Tiny inline icons for the customer's first load (a lucide icon is its own chunk: ~0.2 kB gzip each, and the first-load
// budget has no room for that). Same 24-grid, 2 px round strokes as lucide, so they sit next to it without a seam.
function Svg({ className, children }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {children}
    </svg>
  );
}

export const PlusIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

/** A covered dish (cloche): the stand-in for a dish without a photo. */
export const DishIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M3 17a9 9 0 0 1 18 0M2 20h20M12 6V4" />
  </Svg>
);

export const TableIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M4 9h16M12 9v10M8 19h8" />
  </Svg>
);

export const BagIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2" />
  </Svg>
);

export const ChevronIcon = ({ className }) => (
  <Svg className={className}>
    <path d="m9 6 6 6-6 6" />
  </Svg>
);
