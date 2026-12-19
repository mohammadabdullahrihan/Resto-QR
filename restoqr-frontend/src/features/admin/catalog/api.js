import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '../../../lib/api.js';
import { errorMessage } from '../../../lib/errors.js';
import { toast } from '../../../components/ui/index.js';

// Query keys start with the area name so realtime (menu:updated -> ['menu']) invalidates them.
export const KEYS = {
  categories: ['menu', 'categories'],
  items: ['menu', 'items'],
  item: (id) => ['menu', 'item', id],
  tables: ['tables', 'admin'],
  restaurant: ['restaurant', 'qr-sheet'],
};

const send = (path, method, body) => api(path, { method, body });

// ---- reads ---------------------------------------------------------------------------------
export const useCategories = () => useQuery({ queryKey: KEYS.categories, queryFn: () => api('/menu/categories').then((r) => r.items) });
export const useMenuItems = () => useQuery({ queryKey: KEYS.items, queryFn: () => api('/menu/items').then((r) => r.items) });
export const useMenuItem = (id, enabled = true) => useQuery({ queryKey: KEYS.item(id), queryFn: () => api(`/menu/items/${id}`).then((r) => r.item), enabled });
export const useTables = () => useQuery({ queryKey: KEYS.tables, queryFn: () => api('/tables').then((r) => r.items) });
export const useRestaurantInfo = () => useQuery({ queryKey: KEYS.restaurant, queryFn: () => api('/restaurant').then((r) => r.restaurant) });

/** Shared by the mutations that need a toast when they fail. */
function useFailToast() {
  const { t } = useTranslation();
  return (err) => toast.error(errorMessage(t, err));
}

// ---- categories ----------------------------------------------------------------------------
export function useSaveCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }) => (id ? send(`/menu/categories/${id}`, 'PATCH', body) : send('/menu/categories', 'POST', body)).then((r) => r.category),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS.categories }),
  });
}

export function useDeleteCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => send(`/menu/categories/${id}`, 'DELETE'),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS.categories }),
  });
}

/** Move a category: the list reorders at once and rolls back if the server refuses. */
export function useReorderCategories() {
  const qc = useQueryClient();
  const fail = useFailToast();
  return useMutation({
    mutationFn: (ids) => send('/menu/categories/order', 'PUT', { ids }).then((r) => r.items),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: KEYS.categories });
      const previous = qc.getQueryData(KEYS.categories);
      qc.setQueryData(KEYS.categories, (list) => (list ? ids.map((id) => list.find((c) => c.id === id)).filter(Boolean) : list));
      return { previous };
    },
    onError: (err, _ids, ctx) => {
      if (ctx?.previous) qc.setQueryData(KEYS.categories, ctx.previous);
      fail(err);
    },
    onSuccess: (items) => qc.setQueryData(KEYS.categories, items),
    onSettled: () => qc.invalidateQueries({ queryKey: KEYS.categories }),
  });
}

// ---- items ---------------------------------------------------------------------------------
/**
 * The instant sold-out switch (02 §5). The cached list flips before the request leaves; on failure only
 * that item goes back to its previous value (other in-flight toggles are left alone) and a toast says why.
 */
export function useSetAvailability() {
  const qc = useQueryClient();
  const fail = useFailToast();
  const patch = (id, isAvailable) => qc.setQueryData(KEYS.items, (list) => list?.map((i) => (i.id === id ? { ...i, isAvailable } : i)));
  return useMutation({
    mutationFn: ({ id, isAvailable }) => send(`/menu/items/${id}/availability`, 'PATCH', { isAvailable }).then((r) => r.item),
    onMutate: async ({ id, isAvailable }) => {
      await qc.cancelQueries({ queryKey: KEYS.items });
      patch(id, isAvailable);
      return { was: !isAvailable };
    },
    onError: (err, { id }, ctx) => {
      patch(id, ctx.was);
      fail(err);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: KEYS.items }),
  });
}

export function useSaveItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }) => (id ? send(`/menu/items/${id}`, 'PATCH', body) : send('/menu/items', 'POST', body)).then((r) => r.item),
    onSuccess: (item) => {
      qc.setQueryData(KEYS.item(item.id), item);
      return qc.invalidateQueries({ queryKey: KEYS.items });
    },
  });
}

/** Resolves `{ hidden: true }` when orders reference the item (it is hidden, not removed), else `{ hidden: false }`. */
export function useDeleteItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => send(`/menu/items/${id}`, 'DELETE').then((r) => ({ hidden: r?.hidden === true })),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS.items }),
  });
}

// ---- tables --------------------------------------------------------------------------------
export function useSaveTable() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }) => (id ? send(`/tables/${id}`, 'PATCH', body) : send('/tables', 'POST', body)).then((r) => r.table),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS.tables }),
  });
}

export function useRotateQr() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => send(`/tables/${id}/rotate-qr`, 'POST').then((r) => r.table),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEYS.tables }),
  });
}

/** Ask the server for a signed Cloudinary upload (owner/manager). Not cached: the signature expires. */
export const signUpload = (kind = 'menu') => api('/uploads/sign', { method: 'POST', body: { kind } });
