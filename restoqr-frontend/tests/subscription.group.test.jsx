import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import i18n from '../src/i18n/index.js';
import SubscriptionPage from '../src/features/admin/ops/SubscriptionPage.jsx';
import { PayPanel } from '../src/features/admin/ops/SubscriptionParts.jsx';
import { renderScreen, mockApi, apiError } from './helpers/render.jsx';

configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });
const t = i18n.t.bind(i18n);

// D76: the group renewal checklist on A10, against a mocked GET /subscription and POST /subscription/payments.
const DAY = 86_400_000;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const FEE = { amountPaisa: 99_900, regularPaisa: 199_900, offer: null };
const OUTLETS = [
  { id: 'r1', name: 'পদ্মপাড় কিচেন', slug: 'padmapar', subscriptionStatus: 'active', paidUntil: at(5), current: true },
  { id: 'r2', name: 'পদ্মপাড় ধানমন্ডি', slug: 'padmapar-dhanmondi', subscriptionStatus: 'past_due', paidUntil: at(-3), current: false },
  { id: 'r3', name: 'পদ্মপাড় উত্তরা', slug: 'padmapar-uttara', subscriptionStatus: 'active', paidUntil: at(24), current: false },
];
const sub = (over = {}) => ({
  plan: 'qr_kitchen', subscriptionStatus: 'active', paidUntil: at(5), fee: FEE, payNumber: '01700000000', methods: ['bkash', 'nagad'], periodDays: 30, payments: [], outlets: OUTLETS, package: null, ...over,
});
const PAYMENT = { id: 'p1', method: 'bkash', trxId: 'BK7H2K9LQ1', senderNumber: '01711111111', expectedPaisa: 199_800, status: 'pending', createdAt: at(0), covers: [{ id: 'r1', name: 'পদ্মপাড় কিচেন' }, { id: 'r2', name: 'পদ্মপাড় ধানমন্ডি' }] };

const show = (data, extra = {}) => {
  const fetch = mockApi({ 'GET /subscription': data, ...extra });
  renderScreen(<SubscriptionPage />, { user: { role: 'owner' } });
  return fetch;
};
const box = (name) => screen.getByRole('checkbox', { name: new RegExp(name) });
const quick = (key) => screen.getByRole('button', { name: t(`ops.subscription.group.quick.${key}`) });
const total = () => screen.getByTestId('fee-total');

describe('A10 group renewal: the checklist', () => {
  test('one checkbox per location, all ticked, with the current one tagged and each state named', async () => {
    show(sub());
    const list = await screen.findByRole('list', { name: t('ops.subscription.group.listLabel') });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    screen.getAllByRole('checkbox').forEach((c) => expect(c).toBeChecked());
    expect(within(rows[0]).getByText(t('ops.subscription.group.current'))).toBeInTheDocument();
    expect(within(rows[0]).getByText(t('ops.subscription.group.daysLeft', { count: 5 }))).toBeInTheDocument();
    expect(within(rows[1]).getByText(t('ops.subscription.group.state.expired'))).toBeInTheDocument();
    expect(within(rows[2]).getByText(t('ops.subscription.group.daysLeft', { count: 24 }))).toBeInTheDocument();
    expect(within(rows[1]).queryByText(t('ops.subscription.group.current'))).toBeNull();
  });

  test('a location that never paid says so; a suspended one is disabled and unticked', async () => {
    show(sub({ outlets: [...OUTLETS, { id: 'r4', name: 'নতুন শাখা', slug: 'n', subscriptionStatus: 'active', paidUntil: null, current: false }, { id: 'r5', name: 'বন্ধ শাখা', slug: 'b', subscriptionStatus: 'suspended', paidUntil: at(-30), current: false }] }));
    expect(await screen.findByText(t('ops.subscription.group.state.never'))).toBeInTheDocument();
    expect(screen.getByText(t('ops.subscription.group.state.suspended'))).toBeInTheDocument();
    expect(box('বন্ধ শাখা')).toBeDisabled();
    expect(box('বন্ধ শাখা')).not.toBeChecked();
    expect(box('নতুন শাখা')).toBeChecked();
    expect(total()).toHaveTextContent('৳3,996'); // four renewable locations x 999
  });

  test('the header says n x fee = total and the wallet band and step 2 show the total to send', async () => {
    show(sub());
    await screen.findByTestId('renewal-checklist');
    expect(total()).toHaveTextContent('৳2,997');
    expect(screen.getByTestId('fee-formula')).toHaveTextContent('3');
    expect(screen.getByTestId('fee-formula')).toHaveTextContent('৳999');
    expect(screen.getByTestId('fee-formula')).toHaveTextContent('৳2,997');
    const panel = screen.getByTestId('wallet-panel');
    expect(within(panel).getAllByText(/৳2,997/).length).toBeGreaterThanOrEqual(2); // band + step 2
    fireEvent.click(box('পদ্মপাড় উত্তরা'));
    expect(total()).toHaveTextContent('৳1,998');
    expect(within(screen.getByTestId('wallet-panel')).getAllByText(/৳1,998/).length).toBeGreaterThanOrEqual(2);
  });

  test('while an offer runs the regular price times n is struck through', async () => {
    show(sub({ fee: { ...FEE, offer: { endsAt: at(20) } } }));
    await screen.findByTestId('renewal-checklist');
    expect(total()).toHaveTextContent('৳2,997');
    expect(screen.getByText('৳5,997', { selector: 's' })).toBeInTheDocument();
  });

  test('the quick choices tick what they say', async () => {
    show(sub());
    await screen.findByTestId('renewal-checklist');
    fireEvent.click(quick('due')); // r1 (5 days) and r2 (expired), not r3
    expect(box('পদ্মপাড় কিচেন')).toBeChecked();
    expect(box('পদ্মপাড় ধানমন্ডি')).toBeChecked();
    expect(box('পদ্মপাড় উত্তরা')).not.toBeChecked();
    expect(quick('due')).toHaveAttribute('aria-pressed', 'true');
    expect(total()).toHaveTextContent('৳1,998');
    fireEvent.click(quick('current'));
    expect(box('পদ্মপাড় কিচেন')).toBeChecked();
    expect(box('পদ্মপাড় ধানমন্ডি')).not.toBeChecked();
    expect(quick('current')).toHaveAttribute('aria-pressed', 'true');
    expect(total()).toHaveTextContent('৳999');
    fireEvent.click(quick('all'));
    expect(screen.getAllByRole('checkbox').every((c) => c.checked)).toBe(true);
    expect(quick('all')).toHaveAttribute('aria-pressed', 'true');
  });

  test('with nothing ticked the submit is disabled and a hint says why', async () => {
    show(sub());
    await screen.findByTestId('renewal-checklist');
    screen.getAllByRole('checkbox').forEach((c) => fireEvent.click(c));
    expect(screen.getByText(t('ops.subscription.group.picked', { count: 0 }))).toBeInTheDocument();
    expect(screen.getByTestId('renewal-none')).toHaveTextContent(t('ops.subscription.group.none'));
    expect(screen.getByRole('button', { name: t('ops.subscription.pay.submit') })).toBeDisabled();
    fireEvent.click(box('পদ্মপাড় কিচেন'));
    expect(screen.queryByTestId('renewal-none')).toBeNull();
    expect(screen.getByRole('button', { name: t('ops.subscription.pay.submit') })).toBeEnabled();
  });

  test('the quick choice for due locations is disabled when none is due', async () => {
    show(sub({ outlets: [{ ...OUTLETS[0], paidUntil: at(40) }, { ...OUTLETS[2] }] }));
    await screen.findByTestId('renewal-checklist');
    expect(quick('due')).toBeDisabled();
  });
});

describe('A10 group renewal: the package', () => {
  const four = [...OUTLETS, { id: 'r4', name: 'পদ্মপাড় গুলশান', slug: 'g', subscriptionStatus: 'active', paidUntil: at(20), current: false }];
  const PKG = { discountPercent: 10, count: 4, totalPaisa: 359_600, plainTotalPaisa: 399_600 };

  test('with every location ticked the total is the package price, the plain sum is struck through and the line names the discount', async () => {
    show(sub({ outlets: four, package: PKG }));
    await screen.findByTestId('renewal-checklist');
    expect(total()).toHaveTextContent('৳3,596');
    expect(screen.getByText('৳3,996', { selector: 's' })).toBeInTheDocument();
    expect(screen.getByTestId('package-on')).toHaveTextContent('10%');
    expect(within(screen.getByTestId('wallet-panel')).getAllByText(/৳3,596/).length).toBeGreaterThanOrEqual(2);
  });

  test('a subset is the plain sum with a quiet hint of what renewing everything would save', async () => {
    show(sub({ outlets: four, package: PKG }));
    await screen.findByTestId('renewal-checklist');
    fireEvent.click(box('পদ্মপাড় গুলশান'));
    expect(total()).toHaveTextContent('৳2,997');
    expect(screen.queryByTestId('package-on')).toBeNull();
    expect(screen.getByTestId('package-hint')).toHaveTextContent('৳400');
  });

  test('without a package there is no line at all', async () => {
    show(sub({ outlets: four, package: null }));
    await screen.findByTestId('renewal-checklist');
    expect(screen.queryByTestId('package-on')).toBeNull();
    expect(screen.queryByTestId('package-hint')).toBeNull();
    expect(total()).toHaveTextContent('৳3,996');
  });
});

describe('A10 group renewal: submitting', () => {
  const fill = async () => {
    fireEvent.change(await screen.findByLabelText(t('ops.subscription.pay.trxId'), { selector: 'input' }), { target: { value: 'bk7h2k9lq1' } });
    fireEvent.change(screen.getByLabelText(t('ops.subscription.pay.sender'), { selector: 'input' }), { target: { value: '01711111111' } });
  };
  const send = () => fireEvent.click(screen.getByRole('button', { name: t('ops.subscription.pay.submit') }));

  test('all locations send restaurantIds in list order', async () => {
    const fetch = show(sub(), { 'POST /subscription/payments': [201, { payment: PAYMENT }] });
    await fill();
    send();
    await waitFor(() => expect(fetch.calls('POST /subscription/payments')).toHaveLength(1));
    expect(fetch.calls('POST /subscription/payments')[0].body).toEqual({ method: 'bkash', trxId: 'BK7H2K9LQ1', senderNumber: '01711111111', restaurantIds: ['r1', 'r2', 'r3'] });
  });

  test('a subset sends only those ids', async () => {
    const fetch = show(sub(), { 'POST /subscription/payments': [201, { payment: PAYMENT }] });
    await fill();
    fireEvent.click(quick('due'));
    send();
    await waitFor(() => expect(fetch.calls('POST /subscription/payments')).toHaveLength(1));
    expect(fetch.calls('POST /subscription/payments')[0].body.restaurantIds).toEqual(['r1', 'r2']);
  });

  test('only the current restaurant sends no restaurantIds (the request is the old one)', async () => {
    const fetch = show(sub(), { 'POST /subscription/payments': [201, { payment: PAYMENT }] });
    await fill();
    fireEvent.click(quick('current'));
    send();
    await waitFor(() => expect(fetch.calls('POST /subscription/payments')).toHaveLength(1));
    expect(fetch.calls('POST /subscription/payments')[0].body).toEqual({ method: 'bkash', trxId: 'BK7H2K9LQ1', senderNumber: '01711111111' });
  });

  test('a PAYMENT_PENDING answer keeps the choice (the page refetches and shows the waiting payment if there is one)', async () => {
    const fetch = show(sub(), { 'POST /subscription/payments': apiError(409, 'PAYMENT_PENDING') });
    await fill();
    fireEvent.click(quick('due'));
    send();
    await waitFor(() => expect(fetch.calls('POST /subscription/payments')).toHaveLength(1));
    await waitFor(() => expect(fetch.calls('GET /subscription').length).toBeGreaterThanOrEqual(2));
    expect(box('পদ্মপাড় ধানমন্ডি')).toBeChecked();
    expect(box('পদ্মপাড় উত্তরা')).not.toBeChecked();
  });
});

describe('A10 (D84): the payment area appears when it is needed', () => {
  const running = (over = {}) => sub({ paidUntil: at(21), outlets: [], ...over });

  test('while the period runs (more than 7 days left) there is one "extend" button and no payment area until it is pressed', async () => {
    show(running());
    expect(await screen.findByTestId('subscription-status')).toHaveAttribute('data-state', 'ok');
    expect(screen.queryByTestId('wallet-panel')).toBeNull();
    const button = screen.getByRole('button', { name: t('ops.subscription.extend.show') });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(await screen.findByTestId('wallet-panel')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t('ops.subscription.extend.hide') })).toHaveAttribute('aria-expanded', 'true');
  });

  test('with 7 days or less left, or an expired or never-paid period, the payment area is already there and there is no extend button', async () => {
    for (const paidUntil of [at(5), at(-2), null]) {
      const { unmount } = (show(running({ paidUntil }), {}), { unmount: () => {} });
      expect(await screen.findByTestId('wallet-panel')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: t('ops.subscription.extend.show') })).toBeNull();
      unmount();
      document.body.innerHTML = '';
    }
  });

  test('a group with one location that is due keeps the payment area open even when the current one runs fine', async () => {
    show(sub({ paidUntil: at(21), outlets: [{ ...OUTLETS[0], paidUntil: at(21) }, { ...OUTLETS[1] }] }));
    expect(await screen.findByTestId('renewal-checklist')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t('ops.subscription.extend.show') })).toBeNull();
  });

  test('the old "monthly fee" title is gone', async () => {
    show(running({ paidUntil: null }));
    await screen.findByTestId('wallet-panel');
    expect(screen.queryByText(t('ops.subscription.pay.title'))).toBeNull();
  });
});

describe('A10 group renewal: a location or none', () => {
  test('one location (or none) looks exactly as before: no checklist, no formula, a plain fee', async () => {
    show(sub({ outlets: [] }));
    expect(await screen.findByTestId('wallet-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('renewal-checklist')).toBeNull();
    expect(screen.queryByTestId('fee-formula')).toBeNull();
    expect(total()).toHaveTextContent('৳999');
  });

  test('a group of one is the same', async () => {
    show(sub({ outlets: [OUTLETS[0]] }));
    expect(await screen.findByTestId('wallet-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('renewal-checklist')).toBeNull();
  });

  test('an answer without `outlets` (an older server) is treated as no group', async () => {
    const data = sub();
    delete data.outlets;
    show(data);
    expect(await screen.findByTestId('wallet-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('renewal-checklist')).toBeNull();
  });
});

describe('A10 group renewal: history and the waiting payment', () => {
  test('a payment that covers several locations says how many and names them', async () => {
    show(sub({ payments: [{ ...PAYMENT, status: 'confirmed', periodEnd: at(30) }, { ...PAYMENT, id: 'p2', status: 'rejected', rejectReason: 'x', covers: [{ id: 'r1', name: 'পদ্মপাড় কিচেন' }] }] }));
    const list = await screen.findByRole('list', { name: t('ops.subscription.history.label') });
    const rows = within(list).getAllByRole('listitem');
    expect(within(rows[0]).getByText(t('ops.subscription.history.outlets', { count: 2 }))).toBeInTheDocument();
    expect(within(rows[0]).getByText(/পদ্মপাড় কিচেন, পদ্মপাড় ধানমন্ডি/)).toBeInTheDocument();
    expect(within(rows[1]).queryByText(t('ops.subscription.history.outlets', { count: 1 }))).toBeNull(); // one location: nothing extra
  });

  test('the waiting panel replaces the checklist and names the covered locations', async () => {
    show(sub({ payments: [PAYMENT] }));
    expect(await screen.findByTestId('payment-pending')).toBeInTheDocument();
    expect(screen.queryByTestId('renewal-checklist')).toBeNull();
    expect(within(screen.getByTestId('payment-pending')).getByText(/পদ্মপাড় কিচেন, পদ্মপাড় ধানমন্ডি/)).toBeInTheDocument();
    expect(screen.getByTestId('fee-total')).toHaveTextContent('৳999'); // the page's own fee, as today
  });

  test('offline or without a pay number the checklist is read-only', () => {
    mockApi({});
    renderScreen(<PayPanel data={sub()} waiting={undefined} locked />, { user: { role: 'owner' } });
    screen.getAllByRole('checkbox').forEach((c) => expect(c).toBeDisabled());
  });
});
