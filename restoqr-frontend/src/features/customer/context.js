import { createContext, useContext } from 'react';

// Provided by CustomerLayout: the verified table entry (restaurant, table, menu) and a request helper that
// carries the table token. Pages never touch the token themselves.
export const CustomerContext = createContext(null);

export function useCustomer() {
  const ctx = useContext(CustomerContext);
  if (!ctx) throw new Error('useCustomer must be used inside CustomerLayout');
  return ctx;
}
