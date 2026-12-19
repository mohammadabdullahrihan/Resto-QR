import { screen, waitFor } from '@testing-library/react';

/**
 * The first role="alert" that has text. The toast viewport keeps an (empty) alert live region mounted all the time,
 * so a bare `findByRole('alert')` can resolve on that before the screen's own error appears.
 */
export const findPageAlert = () =>
  waitFor(() => {
    const el = screen.getAllByRole('alert').find((e) => e.textContent.trim() !== '');
    if (!el) throw new Error('no alert with text yet');
    return el;
  });
