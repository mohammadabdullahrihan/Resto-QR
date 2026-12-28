import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Input, Sheet, toast } from '../../components/ui/index.js';
import { errorMessage } from '../../lib/errors.js';
import { useDeleteRestaurant } from './api.js';

/**
 * Delete a restaurant that never paid, with all of its data (D82). Hard to do by accident: the superadmin types the restaurant's code, and
 * the button stays off until it matches. The server decides what may be deleted (a paid or grouped restaurant is refused) and says why.
 */
export default function DeleteRestaurantDialog({ restaurant, onClose, onDeleted }) {
  const { t } = useTranslation();
  const del = useDeleteRestaurant();
  const [typed, setTyped] = useState('');
  const matches = typed.trim() === restaurant.slug;

  function submit(e) {
    e.preventDefault();
    if (!matches || del.isPending) return;
    del.mutate(
      { id: restaurant.id, confirmSlug: typed.trim() },
      {
        onSuccess: () => {
          toast.success(t('super.delete.done', { name: restaurant.name }));
          onDeleted();
        },
        onError: (err) => toast.error(errorMessage(t, err)),
      },
    );
  }

  return (
    <Sheet
      open
      variant="dialog"
      onClose={onClose}
      title={t('super.delete.title', { name: restaurant.name })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="danger" type="submit" form="delete-restaurant" disabled={!matches} loading={del.isPending}>
            {t('super.delete.confirm')}
          </Button>
        </>
      }
    >
      <form id="delete-restaurant" onSubmit={submit} noValidate className="space-y-4">
        <Banner tone="danger">{t('super.delete.warning')}</Banner>
        <ul className="list-disc space-y-1 pl-5 text-base text-text">
          {t('super.delete.list', { returnObjects: true }).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <Input
          label={t('super.delete.typeLabel', { slug: restaurant.slug })}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          dir="ltr"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          size="lg"
        />
      </form>
    </Sheet>
  );
}
