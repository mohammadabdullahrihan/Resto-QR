import fs from 'node:fs';
import path from 'node:path';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { act } from 'react';
import { AnimatedNumber, MotionRoot, PageTransition, Reveal, Stagger, StaggerItem } from '../src/components/motion/index.js';
import { screenKey } from '../src/components/motion/PageTransition.jsx';

const wrap = (ui) => render(<MotionRoot>{ui}</MotionRoot>);

describe('motion toolkit', () => {
  test('Reveal, Stagger and StaggerItem render their content (scroll-triggered motion never hides it for good)', async () => {
    wrap(
      <>
        <Reveal as="section">অনুচ্ছেদ</Reveal>
        <Stagger as="ul">
          <StaggerItem as="li">এক</StaggerItem>
          <StaggerItem as="li">দুই</StaggerItem>
        </Stagger>
      </>,
    );
    expect(screen.getByText('অনুচ্ছেদ')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    // The IntersectionObserver stand-in reports "in view" at once, so the end state is reached.
    await waitFor(() => expect(screen.getByText('অনুচ্ছেদ')).toHaveStyle({ opacity: '1' }));
  });

  test('AnimatedNumber shows the real value on first render and reaches a changed value', async () => {
    const fmt = (n) => `৳${n}`;
    const { rerender } = wrap(<AnimatedNumber value={100} format={fmt} duration={0.05} />);
    expect(screen.getByText('৳100')).toBeInTheDocument();
    rerender(
      <MotionRoot>
        <AnimatedNumber value={250} format={fmt} duration={0.05} />
      </MotionRoot>,
    );
    await waitFor(() => expect(screen.getByText('৳250')).toBeInTheDocument());
  });

  test('PageTransition animates the same element for another screen (never remounts) and ignores moves inside one screen', async () => {
    let go;
    function Probe() {
      go = useNavigate();
      return null;
    }
    const { container } = render(
      <MotionRoot>
        <MemoryRouter initialEntries={['/admin/menu']}>
          <Probe />
          <PageTransition>
            <input aria-label="ঘর" />
          </PageTransition>
        </MemoryRouter>
      </MotionRoot>,
    );
    const wrapper = container.firstChild;
    const input = screen.getByLabelText('ঘর');
    expect(wrapper).not.toHaveStyle({ opacity: '0' }); // the first render is never animated
    act(() => go('/admin/menu/extra'));
    act(() => go('/admin/tables'));
    expect(container.firstChild).toBe(wrapper); // same element
    expect(screen.getByLabelText('ঘর')).toBe(input); // and what is inside is not rebuilt
    await waitFor(() => expect(wrapper).toHaveStyle({ opacity: '1' })); // it faded in again and ended fully visible
  });

  test('screenKey: three segments identify a screen; a parent layout can pass a shorter key', () => {
    expect(screenKey('/admin/menu')).toBe('/admin/menu');
    expect(screenKey('/admin/menu/items/42')).toBe('/admin/menu');
    expect(screenKey('/staff/kitchen')).toBe('/staff/kitchen');
  });
});

// The customer's phone gets CSS motion only (its first load has a tight size budget, docs/04 §9). The library may be used by the public, staff,
// admin and super screens; this keeps it out of the customer code and out of the UI kit the customer shares (check:bundle checks the built files too).
const FORBIDDEN_DIRS = ['src/features/customer', 'src/components/ui', 'src/lib', 'src/stores', 'src/i18n'];
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

describe('where framer-motion may be imported', () => {
  test.each(FORBIDDEN_DIRS)('%s never imports framer-motion or components/motion', (dir) => {
    const offenders = walk(path.resolve(import.meta.dirname, '..', dir))
      .filter((f) => /\.(jsx?|mjs)$/.test(f))
      .filter((f) => /from ['"](framer-motion|motion\/react)['"]|components\/motion/.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
