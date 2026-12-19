import { render } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import '../src/i18n/index.js';
import { ToastViewport, useToastStore } from '../src/components/ui/index.js';
import CustomerLayout from '../src/features/customer/CustomerLayout.jsx';
import CustomerMenu from '../src/features/customer/CustomerMenu.jsx';
import CartPage from '../src/features/customer/CartPage.jsx';
import OrderPage from '../src/features/customer/OrderPage.jsx';
import { useCooldown } from '../src/features/customer/callCooldown.js';
import { useCartStore } from '../src/stores/cartStore.js';

export const SLUG = 'demo';
export const QR = 'AbCdEfGhIjKlMnOpQrStUv'; // 22 chars like a real printed token
export const BASE = `/r/${SLUG}/t/${QR}`;
export const TOKEN = 'table-session-jwt';

export const item = (over = {}) => ({
  id: 'i1',
  nameBn: 'কাচ্চি বিরিয়ানি',
  nameEn: 'Kacchi Biryani',
  descriptionBn: 'খাসির মাংস দিয়ে',
  price: 25000,
  image: null,
  variants: [],
  isAvailable: true,
  prepTimeMin: 20,
  tags: [],
  ...over,
});

export const entryBody = ({ ordersEnabled = true, categories, restaurant = {}, sessionToken = TOKEN } = {}) => ({
  restaurant: { id: 'r1', name: 'ডেমো রেস্টুরেন্ট', slug: SLUG, logo: null, vatPercent: 5, serviceChargePercent: 10, ordersEnabled, ...restaurant },
  table: { id: 't1', label: '5', section: null },
  menu: {
    categories: categories ?? [
      {
        id: 'c1',
        nameBn: 'ভাত',
        nameEn: 'Rice',
        items: [
          item(),
          item({ id: 'i2', nameBn: 'তেহারি', nameEn: null, price: 18000, variants: [{ id: 'v1', name: 'হাফ', priceDelta: 0 }, { id: 'v2', name: 'ফুল', priceDelta: 8000 }] }),
          item({ id: 'i3', nameBn: 'মোরগ পোলাও', price: 30000, isAvailable: false }),
        ],
      },
      { id: 'c2', nameBn: 'পানীয়', nameEn: 'Drinks', items: [item({ id: 'i4', nameBn: 'লাচ্ছি', price: 8000, image: { url: 'https://res.cloudinary.com/x/image/upload/v1/lassi.jpg', width: 800, height: 600 } })] },
    ],
  },
  ...(sessionToken !== undefined && { sessionToken }),
});

export const customerOrder = (over = {}) => ({
  id: 'o1',
  orderNo: 12,
  status: 'placed',
  items: [{ name: 'কাচ্চি বিরিয়ানি', variant: null, unitPrice: 25000, qty: 2, note: null, lineTotal: 50000, status: 'pending' }],
  subtotal: 50000,
  vat: 2500,
  serviceCharge: 5000,
  total: 57500,
  tableNote: null,
  placedAt: '2026-12-19T06:00:00.000Z',
  confirmedAt: null,
  preparingAt: null,
  readyAt: null,
  servedAt: null,
  rejectionReasonCode: null,
  rejectionNote: null,
  cancelledAt: null,
  ...over,
});

export function resetCustomer() {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('lang', 'bn');
  useCartStore.setState({ tableId: null, lines: [], tableNote: '', attempt: null });
  useToastStore.getState().clear();
  useCooldown.getState().reset();
}

/** The customer routes exactly as routes.jsx nests them (layout + menu / cart / order), minus lazy loading. */
export function renderCustomer(route = BASE, { state } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: route, state }]}>
        <Routes>
          <Route path="/r/:slug/t/:token" element={<CustomerLayout />}>
            <Route index element={<CustomerMenu />} />
            <Route path="cart" element={<CartPage />} />
            <Route path="order/:orderId" element={<OrderPage />} />
          </Route>
        </Routes>
        <ToastViewport />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { ...utils, client };
}
