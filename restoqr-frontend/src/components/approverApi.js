import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api.js';

/** Active owners/managers with an approval PIN: id, name, role. A cashier cannot list users, so this is their view. */
export const useApprovers = (enabled = true) =>
  useQuery({ queryKey: ['refunds', 'approvers'], queryFn: () => api('/refunds/approvers').then((r) => r.items), enabled });
