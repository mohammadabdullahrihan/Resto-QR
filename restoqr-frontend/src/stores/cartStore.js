import { create } from 'zustand';
import { LIMITS } from '../lib/pricing.js';

// The customer's cart (docs/02 C1/C3): Zustand + localStorage, one record per table, so a reload (or a
// dropped signal) never loses it. It stores ids, quantities and notes only; prices and names are looked up
// from the live menu, so a price change shows up instead of being frozen in the cart.
//
// `attempt` is the idempotency handle of the order being sent: one clientOrderId per distinct cart content,
// persisted, so a retry after a lost response replays the SAME order on the server instead of creating a
// second one. Editing the cart changes its signature and therefore starts a new attempt.

const KEY = (tableId) => `rq.cart.${tableId}`;
const EMPTY = { lines: [], tableNote: '', attempt: null };

const newId = () =>
  globalThis.crypto?.randomUUID?.() ??
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r % 4) + 8).toString(16);
  });

function readRecord(tableId) {
  try {
    const data = JSON.parse(localStorage.getItem(KEY(tableId)) ?? 'null');
    if (!data || !Array.isArray(data.lines)) return EMPTY;
    return { lines: data.lines, tableNote: data.tableNote ?? '', attempt: data.attempt ?? null };
  } catch {
    return EMPTY;
  }
}

function persist({ tableId, lines, tableNote, attempt }) {
  if (!tableId) return;
  try {
    if (!lines.length && !tableNote) localStorage.removeItem(KEY(tableId));
    else localStorage.setItem(KEY(tableId), JSON.stringify({ lines, tableNote, attempt }));
  } catch {
    /* storage full / blocked: the cart still works for this visit */
  }
}

/** What the server will receive: ids, quantities, notes. Also the signature that ties a clientOrderId to this content. */
export const orderPayload = ({ lines, tableNote }) => ({
  items: lines.map((l) => ({ menuItemId: l.menuItemId, ...(l.variantId && { variantId: l.variantId }), qty: l.qty, ...(l.note && { note: l.note }) })),
  ...(tableNote.trim() && { tableNote: tableNote.trim() }),
});
const signature = (state) => JSON.stringify(orderPayload(state));

const NONE = Object.freeze([]);
/** Selector: this table's lines, or a stable empty list while another table's (or no) cart is loaded. */
export const linesOf = (tableId) => (s) => (s.tableId === tableId ? s.lines : NONE);

export const useCartStore = create((set, get) => {
  // Every change writes through to localStorage and drops a stale attempt (the content no longer matches it).
  const commit = (patch) => {
    const next = { ...get(), ...patch };
    if (next.attempt && next.attempt.sig !== signature(next)) next.attempt = null;
    persist(next);
    set({ lines: next.lines, tableNote: next.tableNote, attempt: next.attempt });
  };

  return {
    tableId: null,
    ...EMPTY,

    /** Switch to a table's cart (called once the entry response says which table this is). */
    load(tableId) {
      if (get().tableId === tableId) return;
      set({ tableId, ...readRecord(tableId) });
    },

    /** Add a line, merging with an identical one (same item, variant and note). Returns false when the cart is full. */
    add({ menuItemId, variantId = null, qty, note = '', name }) {
      const lines = get().lines;
      const cleanNote = note.trim();
      const same = lines.find((l) => l.menuItemId === menuItemId && (l.variantId ?? null) === variantId && (l.note ?? '') === cleanNote);
      if (same) {
        commit({ lines: lines.map((l) => (l === same ? { ...l, qty: Math.min(LIMITS.maxQty, l.qty + qty) } : l)) });
        return true;
      }
      if (lines.length >= LIMITS.maxLines) return false;
      commit({ lines: [...lines, { id: newId(), menuItemId, variantId, qty: Math.min(LIMITS.maxQty, qty), note: cleanNote, name }] });
      return true;
    },

    setQty(id, qty) {
      if (qty < 1) return get().remove(id);
      commit({ lines: get().lines.map((l) => (l.id === id ? { ...l, qty: Math.min(LIMITS.maxQty, qty) } : l)) });
      return undefined;
    },

    setNote(id, note) {
      commit({ lines: get().lines.map((l) => (l.id === id ? { ...l, note } : l)) });
    },

    remove(id) {
      commit({ lines: get().lines.filter((l) => l.id !== id) });
    },

    /** Put a removed line back where it was (the undo toast). */
    restore(line, index) {
      const lines = get().lines.filter((l) => l.id !== line.id);
      lines.splice(Math.min(index, lines.length), 0, line);
      commit({ lines });
    },

    setTableNote(tableNote) {
      commit({ tableNote });
    },

    clear() {
      commit({ lines: [], tableNote: '', attempt: null });
    },

    /** The clientOrderId for sending the cart as it is now: created once, reused on every retry of the same content. */
    clientOrderId() {
      const state = get();
      const sig = signature(state);
      if (state.attempt?.sig === sig) return state.attempt.clientOrderId;
      const attempt = { clientOrderId: newId(), sig };
      persist({ ...state, attempt });
      set({ attempt });
      return attempt.clientOrderId;
    },
  };
});
