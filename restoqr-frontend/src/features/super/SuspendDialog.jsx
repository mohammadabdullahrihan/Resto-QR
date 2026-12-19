import { useTranslation } from 'react-i18next';
import { ConfirmDialog, toast } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';
import { useSetSuspended } from './api.js';

/** Confirm, then suspend/reactivate `restaurant`. `restaurant` null = closed. */
export default function SuspendDialog({ restaurant, onClose }) {
  const { t } = useTranslation();
  const mutation = useSetSuspended();
  const suspend = restaurant?.subscriptionStatus !== 'suspended';
  const key = suspend ? 'super.suspend' : 'super.unsuspend';
  const name = restaurant?.name ?? '';

  return (
    <ConfirmDialog
      open={Boolean(restaurant)}
      title={t(`${key}.title`)}
      body={t(`${key}.body`, { name })}
      confirmLabel={t(`${key}.confirm`)}
      tone={suspend ? 'danger' : 'primary'}
      busy={mutation.isPending}
      onCancel={onClose}
      onConfirm={() =>
        mutation.mutate(
          { id: restaurant.id, suspended: suspend },
          {
            onSuccess: () => {
              toast.success(t(`${key}.done`, { name }));
              onClose();
            },
            onError: (err) => {
              toast.error(errorMessage(t, err));
              onClose();
            },
          },
        )
      }
    />
  );
}
