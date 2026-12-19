import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { localName } from '../../lib/format.js';

/**
 * Names for the waiter UI in the interface language (Bangla when the owner gave no English name).
 * Order lines only store the Bangla name the customer saw, so a line's name is looked up from the menu by item id
 * and falls back to the stored one when the item is gone. Returns { nameOfItem(item), nameOfLine(line) }.
 */
export function useNames(menuItems) {
  const { i18n } = useTranslation();
  const lng = i18n.language;
  const byId = useMemo(() => new Map((menuItems ?? []).map((m) => [m.id, m])), [menuItems]);
  const nameOfItem = useCallback((item) => localName(item, lng), [lng]);
  const nameOfLine = useCallback((line) => (byId.has(line.menuItemId) ? localName(byId.get(line.menuItemId), lng) : line.name), [byId, lng]);
  return { nameOfItem, nameOfLine, lng };
}
