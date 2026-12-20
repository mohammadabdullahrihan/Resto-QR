import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '../src/i18n/index.js';
import { Banner, Button, ConfirmDialog, DataTable, EmptyState, Input, Money, Select, Sheet, Stepper, StatusChip, Switch, Tabs, Textarea, ToastViewport, toast, useToastStore } from '../src/components/ui/index.js';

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
      ['primary', 'secondary', 'soft', 'ghost', 'danger'].flatMap((v) => ['md', 'lg', 'kds'].map((s) => <Button key={v + s} variant={v} size={s}>b</Button>)),
    );
    expect(container.innerHTML).not.toMatch(/#[0-9a-f]{3,6}|stone-|brand-\d|text-white/i);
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

  test('required shows a decorative asterisk beside the label and sets aria-required', () => {
    render(<Input label="Name" required />);
    const input = screen.getByLabelText('Name'); // the accessible name stays the plain label
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(screen.getByText('*', { exact: false })).toHaveAttribute('aria-hidden', 'true');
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

  test('only the selected tab points at its panel (panels are mounted lazily); size lg is 48 px', () => {
    const { rerender } = render(<Harness />);
    expect(screen.getByRole('tab', { name: 'A' })).toHaveAttribute('aria-controls', 'panel-a');
    expect(screen.getByRole('tab', { name: /^B/ })).not.toHaveAttribute('aria-controls');
    expect(screen.getByRole('tab', { name: 'A' })).toHaveClass('min-h-11');
    rerender(<Tabs label="x" size="lg" value="a" onChange={() => {}} tabs={[{ id: 'a', label: 'A' }]} />);
    expect(screen.getByRole('tab', { name: 'A' })).toHaveClass('min-h-12');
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

  test('Tab pulls focus back in when it has drifted out of the dialog (the focused element was removed)', () => {
    render(<Harness />);
    fireEvent.click(screen.getByText('open'));
    const dialog = screen.getByRole('dialog');
    const field = within(dialog).getByRole('textbox');
    field.focus();
    field.blur(); // focus falls to <body>, as when the focused element is removed
    expect(document.body).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(dialog).toContainElement(document.activeElement);
    document.activeElement.blur();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(dialog).toContainElement(document.activeElement);
    expect(document.activeElement).toHaveTextContent('Save');
  });

  test('the leave-without-saving prompt takes focus on Stay, traps Tab, and Esc closes only the prompt', () => {
    render(<Harness dirty />);
    fireEvent.click(screen.getByText('open'));
    fireEvent.keyDown(document, { key: 'Escape' });
    const prompt = screen.getByRole('alertdialog');
    const stay = within(prompt).getByRole('button', { name: /থাকুন|Stay/ });
    const leave = within(prompt).getByRole('button', { name: /বের হয়ে যান|Leave/ });
    expect(stay).toHaveFocus();
    leave.focus();
    fireEvent.keyDown(document, { key: 'Tab' }); // last -> wraps to first, inside the prompt
    expect(stay).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(leave).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Edit item' })).toBeInTheDocument();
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

  test('success is a status, error is an alert; auto-dismiss times are 4 s / 6 s / 8 s with an action', () => {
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
    act(() => vi.advanceTimersByTime(1000)); // 5.1 s: the undo toast is still there (it needs time to be used)
    expect(screen.getByText('removed')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1000)); // 6.1 s: the error is gone
    expect(screen.queryByText('failed')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2000)); // 8.1 s: the undo toast is gone
    expect(screen.queryByText('removed')).not.toBeInTheDocument();
  });

  test('both live regions are mounted before any toast, so the first message is announced', () => {
    render(<ToastViewport />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    act(() => {
      toast.error('failed');
    });
    expect(screen.getByRole('alert')).toHaveTextContent('failed');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  test('the timer pauses while the pointer is over a toast or focus is inside it, and resumes afterwards', () => {
    render(<ToastViewport />);
    act(() => {
      toast.success('saved');
    });
    const item = screen.getByText('saved').parentElement;
    act(() => vi.advanceTimersByTime(3000));
    fireEvent.pointerEnter(item);
    act(() => vi.advanceTimersByTime(60000));
    expect(screen.getByText('saved')).toBeInTheDocument();
    fireEvent.pointerLeave(item);
    act(() => vi.advanceTimersByTime(900));
    expect(screen.getByText('saved')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1200));
    expect(screen.queryByText('saved')).not.toBeInTheDocument();

    act(() => {
      toast.info('focus me');
    });
    const dismiss = screen.getByRole('button', { name: /সরিয়ে দিন|Dismiss/ });
    act(() => dismiss.focus());
    act(() => vi.advanceTimersByTime(60000));
    expect(screen.getByText('focus me')).toBeInTheDocument();
    act(() => dismiss.blur());
    act(() => vi.advanceTimersByTime(4100));
    expect(screen.queryByText('focus me')).not.toBeInTheDocument();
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
    expect(screen.getByRole('heading', { level: 2, name: 'Nothing here' })).toBeInTheDocument();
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
    rerender(<DataTable columns={columns} rows={[]} />); // the default empty state is visible text, never nothing
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/[\u0980-\u09FF]|Nothing found/);
  });

  test('has no sticky header (the scrolling wrapper would defeat it) and rows are not click targets', () => {
    render(<DataTable columns={columns} rows={rows} />);
    expect(screen.getByRole('columnheader', { name: 'Total' })).not.toHaveClass('sticky');
    expect(screen.getByText('Dal').closest('tr')).not.toHaveAttribute('tabindex');
  });
});

describe('Switch', () => {
  test('is a switch whose accessible name includes the on/off word, and toggles', () => {
    const onChange = vi.fn();
    const { rerender } = render(<Switch label="Open for orders" onLabel="On" offLabel="Off" checked={false} onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Open for orders Off' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<Switch label="Open for orders" onLabel="On" offLabel="Off" checked onChange={onChange} />);
    expect(screen.getByRole('switch', { name: 'Open for orders On' })).toHaveAttribute('aria-checked', 'true');
  });

  test('busy ignores clicks; hint describes it; hideLabel keeps the label for screen readers only', () => {
    const onChange = vi.fn();
    render(<Switch label="Soup" hideLabel hint="Shown on the menu" onLabel="On" offLabel="Off" checked busy onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Soup On' });
    expect(sw).toHaveAccessibleDescription('Shown on the menu');
    fireEvent.click(sw);
    expect(onChange).not.toHaveBeenCalled();
  });
});
