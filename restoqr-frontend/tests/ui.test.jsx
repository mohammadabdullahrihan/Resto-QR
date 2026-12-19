import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '../src/i18n/index.js';
import { Banner, Button, ConfirmDialog, DataTable, EmptyState, Input, Money, Select, Sheet, Stepper, StatusChip, Tabs, Textarea, ToastViewport, toast, useToastStore } from '../src/components/ui/index.js';

describe('Button', () => {
  test('runs onClick, and stays inert while loading with the label kept and aria-busy set', () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Save</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(<Button loading onClick={onClick}>Save</Button>);
    const busy = screen.getByRole('button', { name: 'Save' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(busy);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('disabled is a real disabled button; icon buttons keep their aria-label', () => {
    render(
      <>
        <Button disabled>Nope</Button>
        <Button icon aria-label="Close">x</Button>
      </>,
    );
    expect(screen.getByRole('button', { name: 'Nope' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Close' })).toBeEnabled();
  });

  test('every variant and size is token-only (no raw colours)', () => {
    const { container } = render(
      ['primary', 'secondary', 'ghost', 'danger'].flatMap((v) => ['md', 'lg', 'kds'].map((s) => <Button key={v + s} variant={v} size={s}>b</Button>)),
    );
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,6}|stone-|brand-|text-white/i);
  });
});

describe('Input / Textarea / Select', () => {
  test('the label is tied to the control and an error is announced and described', () => {
    render(<Input label="Email" error="Not an email" />);
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Not an email');
    expect(screen.getByRole('alert')).toHaveTextContent('Not an email');
  });

  test('hint text describes the control when there is no error; disabled and textarea/select work', () => {
    render(
      <>
        <Input label="Price" hint="In taka" disabled />
        <Textarea label="Note" rows={2} />
        <Select label="Role" defaultValue="b">
          <option value="a">A</option>
          <option value="b">B</option>
        </Select>
      </>,
    );
    expect(screen.getByLabelText('Price')).toHaveAccessibleDescription('In taka');
    expect(screen.getByLabelText('Price')).toBeDisabled();
    expect(screen.getByLabelText('Note')).toBeInTheDocument();
    expect(screen.getByLabelText('Role')).toHaveValue('b');
  });
});

describe('StatusChip', () => {
  test.each(['placed', 'confirmed', 'preparing', 'ready', 'served', 'paid', 'rejected', 'cancelled'])('%s shows its Bangla label (never colour alone)', (s) => {
    render(<StatusChip status={s} />);
    expect(screen.getByText(/[\u0980-\u09FF]/)).toBeInTheDocument();
  });
});

describe('Tabs', () => {
  function Harness() {
    const [v, setV] = useState('a');
    return <Tabs label="demo" value={v} onChange={setV} tabs={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B', badge: 3 }, { id: 'c', label: 'C' }]} />;
  }

  test('roving tabindex, arrow keys wrap, Home/End jump, badge shown', () => {
    render(<Harness />);
    const tab = (n) => screen.getByRole('tab', { name: new RegExp(`^${n}`) });
    expect(tab('A')).toHaveAttribute('aria-selected', 'true');
    expect(tab('A')).toHaveAttribute('tabindex', '0');
    expect(tab('B')).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(tab('A'), { key: 'ArrowRight' });
    expect(tab('B')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('B'), { key: 'End' });
    expect(tab('C')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('C'), { key: 'ArrowRight' });
    expect(tab('A')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('A'), { key: 'ArrowLeft' });
    expect(tab('C')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('3')).toBeInTheDocument();
  });
});

describe('Stepper', () => {
  test('changes the value within bounds and announces it', () => {
    const onChange = vi.fn();
    render(<Stepper value={2} min={1} max={3} onChange={onChange} />);
    expect(screen.getByRole('status')).toHaveTextContent('2');
    fireEvent.click(screen.getByRole('button', { name: /বাড়ান|Increase/ }));
    expect(onChange).toHaveBeenLastCalledWith(3);
    fireEvent.click(screen.getByRole('button', { name: /কমান|Decrease/ }));
    expect(onChange).toHaveBeenLastCalledWith(1);
  });

  test('plus is disabled at max; minus is disabled at min, or becomes remove when onRemove is given', () => {
    const onRemove = vi.fn();
    const { rerender } = render(<Stepper value={3} min={1} max={3} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: /বাড়ান|Increase/ })).toBeDisabled();
    rerender(<Stepper value={1} min={1} max={3} onChange={() => {}} />);
    expect(screen.getByRole('button', { name: /কমান|Decrease/ })).toBeDisabled();
    rerender(<Stepper value={1} min={1} max={3} onChange={() => {}} onRemove={onRemove} />);
    fireEvent.click(screen.getByRole('button', { name: /সরান|Remove/ }));
    expect(onRemove).toHaveBeenCalled();
  });
});

describe('Sheet', () => {
  function Harness({ dirty = false }) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button onClick={() => setOpen(true)}>open</button>
        <Sheet open={open} onClose={() => setOpen(false)} title="Edit item" dirty={dirty} footer={<button>Save</button>}>
          <input aria-label="name" />
        </Sheet>
      </>
    );
  }

  test('is a labelled modal dialog, moves focus in, traps Tab, closes on Esc and returns focus', () => {
    render(<Harness />);
    const opener = screen.getByText('open');
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Edit item' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toContainElement(document.activeElement);

    const focusables = within(dialog).getAllByRole('button').concat(within(dialog).getAllByRole('textbox'));
    const last = within(dialog).getByText('Save');
    last.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(dialog).toContainElement(document.activeElement); // wrapped, did not leave the dialog
    expect(focusables.length).toBeGreaterThan(2);

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  test('a dirty sheet asks before closing; staying keeps it open, leaving closes it', () => {
    render(<Harness dirty />);
    fireEvent.click(screen.getByText('open'));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /থাকুন|Stay/ }));
    expect(screen.getByRole('dialog', { name: 'Edit item' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: /বের হয়ে যান|Leave/ }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('ConfirmDialog calls the right handler', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog open title="Delete?" body="Sure" confirmLabel="Yes" tone="danger" onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'Yes' }));
    expect(onConfirm).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /বাতিল|Cancel/ }));
    expect(onCancel).toHaveBeenCalled();
  });
});

describe('Toast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useToastStore.getState().clear();
  });
  afterEach(() => vi.useRealTimers());

  test('success is a status, error is an alert; auto-dismiss times are 4 s / 6 s / 5 s with an action', () => {
    render(<ToastViewport />);
    act(() => {
      toast.success('saved');
      toast.error('failed');
      toast.undo('removed', { label: 'Undo', onClick: () => {} });
    });
    expect(screen.getByText('saved').closest('[role]')).toHaveAttribute('role', 'status');
    expect(screen.getByText('failed').closest('[role]')).toHaveAttribute('role', 'alert');
    act(() => vi.advanceTimersByTime(4100));
    expect(screen.queryByText('saved')).not.toBeInTheDocument();
    expect(screen.getByText('failed')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1000)); // 5.1 s: the undo toast is gone
    expect(screen.queryByText('removed')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1000)); // 6.1 s: the error is gone
    expect(screen.queryByText('failed')).not.toBeInTheDocument();
  });

  test('shows at most three and the action runs then dismisses', () => {
    render(<ToastViewport />);
    const undo = vi.fn();
    act(() => {
      toast.info('one');
      toast.info('two');
      toast.info('three');
      toast.undo('four', { label: 'Undo', onClick: undo });
    });
    expect(screen.queryByText('one')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalled();
    expect(screen.queryByText('four')).not.toBeInTheDocument();
  });
});

describe('Banner / EmptyState / Money', () => {
  test('a danger banner is an alert, others are status', () => {
    render(
      <>
        <Banner tone="danger">bad</Banner>
        <Banner tone="info">fyi</Banner>
      </>,
    );
    expect(screen.getByText('bad').closest('[role]')).toHaveAttribute('role', 'alert');
    expect(screen.getByText('fyi').closest('[role]')).toHaveAttribute('role', 'status');
  });

  test('empty state shows its one action; money is taka in Western digits', () => {
    render(
      <>
        <EmptyState title="Nothing here" body="Add one" action={<button>Add</button>} />
        <Money paisa={12000} />
        <Money paisa={1250000} />
      </>,
    );
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add' })).toBeInTheDocument();
    expect(screen.getByText('৳120')).toBeInTheDocument();
    expect(screen.getByText('৳12,500')).toBeInTheDocument();
  });
});

describe('DataTable', () => {
  const columns = [
    { key: 'name', header: 'Name', sortable: true },
    { key: 'total', header: 'Total', align: 'right', render: (r) => <Money paisa={r.total} /> },
  ];
  const rows = [{ id: '1', name: 'Rice', total: 10000 }, { id: '2', name: 'Dal', total: 5000 }];

  test('renders rows, marks the sorted column with aria-sort and asks to sort on click', () => {
    const onSort = vi.fn();
    render(<DataTable columns={columns} rows={rows} sort={{ key: 'name', dir: 'asc' }} onSort={onSort} />);
    expect(screen.getByRole('columnheader', { name: /Name/ })).toHaveAttribute('aria-sort', 'ascending');
    expect(screen.getByText('৳100')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('columnheader', { name: /Name/ })).getByRole('button'));
    expect(onSort).toHaveBeenCalledWith({ key: 'name', dir: 'desc' });
  });

  test('loading shows skeletons, empty shows the empty node, row click works', () => {
    const { rerender } = render(<DataTable columns={columns} rows={[]} loading />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    rerender(<DataTable columns={columns} rows={[]} empty={<p>no rows</p>} />);
    expect(screen.getByText('no rows')).toBeInTheDocument();
    const onRowClick = vi.fn();
    rerender(<DataTable columns={columns} rows={rows} onRowClick={onRowClick} />);
    fireEvent.click(screen.getByText('Dal'));
    expect(onRowClick).toHaveBeenCalledWith(rows[1]);
  });
});
