import { useTranslation } from 'react-i18next';
import { toast } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';
import { useServeOrder, useTableLabels } from './api.js';

/**
 * "পরিবেশিত" for a ready order. Optimistic; without a connection it is queued (docs/02 §5). A 409 means someone
 * else already moved the order: the lists refresh (api.js) and the waiter is told.
 */
export function useServeAction() {
  const { t } = useTranslation();
  const labels = useTableLabels();
  const serve = useServeOrder();
  return {
    serve: (order) =>
      serve.mutate(
        { order, tableLabel: labels.get(order.tableId) ?? null },
        {
          onSuccess: ({ queued }) => (queued ? toast.info(t('waiter.actions.serveQueued', { no: order.orderNo })) : toast.success(t('waiter.actions.served', { no: order.orderNo }))),
          onError: (e) => toast.error(errorMessage(t, e)),
        },
      ),
    servingId: serve.isPending ? serve.variables?.order.id : null,
  };
}
