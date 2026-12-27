import { fireEvent, render, screen } from '@testing-library/react';
import { Bell } from 'lucide-react';
import '../src/i18n/index.js';
import { Avatar, Badge, Card, Chip, ChipRow, EmptyState, IconTile, Illustration, PriceTag, SectionHeader, Skeleton, StatCard, initialsOf } from '../src/components/ui/index.js';

describe('Visual-refresh primitives', () => {
  test('Card variants compose the surface classes; interactive adds hover feedback; selected adds the ring', () => {
    render(
      <>
        <Card data-testid="d">a</Card>
        <Card data-testid="f" variant="flat">a</Card>
        <Card data-testid="r" variant="raised" padding="lg">a</Card>
        <Card data-testid="t" variant="tinted">a</Card>
        <Card data-testid="i" variant="interactive" as="button">a</Card>
        <Card data-testid="s" selected>a</Card>
      </>,
    );
    expect(screen.getByTestId('d')).toHaveClass('surface-card', 'p-4');
    expect(screen.getByTestId('f')).toHaveClass('surface-flat');
    expect(screen.getByTestId('r')).toHaveClass('surface-raised', 'p-5');
    expect(screen.getByTestId('t')).toHaveClass('surface-tinted');
    expect(screen.getByTestId('i')).toHaveClass('surface-interactive');
    expect(screen.getByTestId('s')).toHaveClass('ring-primary');
  });

  test('IconTile is decorative; Badge keeps its label', () => {
    const { container } = render(
      <>
        <IconTile icon={Bell} tone="success" size="lg" />
        <Badge tone="warning" dot>New</Badge>
      </>,
    );
    expect(container.querySelector('span[aria-hidden="true"] svg')).not.toBeNull();
    expect(screen.getByText('New')).toHaveClass('bg-warning-bg');
  });

  test('StatCard shows label, value, hint and trend text; a skeleton while loading; a link when `as` is given', () => {
    const { rerender } = render(<StatCard label="Revenue" value="৳120" icon={Bell} hint="since 9am" trend={{ direction: 'up', label: '+8%' }} />);
    expect(screen.getByText('Revenue')).toBeInTheDocument();
    expect(screen.getByText('৳120')).toBeInTheDocument();
    expect(screen.getByText('+8%')).toBeInTheDocument();
    expect(screen.getByText('since 9am')).toBeInTheDocument();
    rerender(<StatCard label="Revenue" value="৳120" loading as="a" href="/x" />);
    expect(screen.queryByText('৳120')).toBeNull();
    expect(screen.getByRole('link')).toHaveAttribute('href', '/x');
  });

  test('SectionHeader renders the heading level and the action', () => {
    render(<SectionHeader title="Today" subtitle="Dec 21" action={<button type="button">See all</button>} as="h3" />);
    expect(screen.getByRole('heading', { level: 3, name: 'Today' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'See all' })).toBeInTheDocument();
  });

  test('Chip is a toggle with aria-pressed; ChipRow is a named group', () => {
    const onClick = vi.fn();
    render(
      <ChipRow label="Categories">
        <Chip active onClick={onClick} count={3}>Rice</Chip>
        <Chip>Fish</Chip>
      </ChipRow>,
    );
    expect(screen.getByRole('group', { name: 'Categories' })).toBeInTheDocument();
    const rice = screen.getByRole('button', { name: /Rice/ });
    expect(rice).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Fish' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(rice);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('Avatar initials skip titles, keep Bangla vowel signs attached, and the avatar is decorative unless labelled', () => {
    expect(initialsOf('Ada Lovelace')).toBe('AL');
    expect(initialsOf('Md. Rafiqul Islam')).toBe('RI');
    expect(initialsOf('মোঃ রফিকুল ইসলাম')).toBe('রই');
    expect(initialsOf('কিচেন')).toBe('কি');
    expect(initialsOf('')).toBe('');
    const { container, rerender } = render(<Avatar name="Ada Lovelace" />);
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    rerender(<Avatar name="Ada Lovelace" label="Ada, owner" />);
    expect(screen.getByRole('img', { name: 'Ada, owner' })).toHaveTextContent('AL');
  });

  test('PriceTag formats integer paisa and exposes the old price to screen readers', () => {
    render(<PriceTag paisa={12000} compareAtPaisa={15000} compareLabel="was" prefix="from" />);
    expect(screen.getByText('৳120')).toBeInTheDocument();
    expect(screen.getByText('from')).toBeInTheDocument();
    expect(screen.getByText(/was/)).toHaveClass('sr-only');
  });

  test('EmptyState draws the illustration (decorative) instead of the icon disc; Skeleton uses the skeleton token', () => {
    const { container } = render(<EmptyState title="Nothing yet" illustration={<Illustration name="receipt" />} />);
    expect(screen.getByRole('heading', { name: 'Nothing yet' })).toBeInTheDocument();
    expect(container.querySelector('[aria-hidden="true"] img')).not.toBeNull(); // the 3D icon (D48), decorative
    const sk = render(<Skeleton className="h-4" />);
    expect(sk.container.firstChild).toHaveClass('bg-skeleton');
  });
});
