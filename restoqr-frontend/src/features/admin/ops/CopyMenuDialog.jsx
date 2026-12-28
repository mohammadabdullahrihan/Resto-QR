import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Banner, Button, buttonClass, Icon3D, Sheet } from '../../../components/ui/index.js';
import { useCopyMenu } from './api.js';
import { copyAddedNothing, copyCounts, copySentence, outletErrorMessage } from './outletHelpers.js';

/** One count of the result: a big number over what it counts. */
function Figure({ value, label }) {
  return (
    <div className="min-w-0 flex-1 px-3 first:pl-0 last:pr-0">
      <dt className="text-sm text-text-2">{label}</dt>
      <dd className="type-stat text-text">{value}</dd>
    </div>
  );
}

const RULES = [
  ['adds', 'check'],
  ['keeps', 'shield'],
  ['photos', 'warning'],
];

/**
 * Copy `from`'s menu into `to` (the CURRENT outlet), in two steps in one dialog: first the plain rules (it only adds; nothing is deleted or
 * overwritten; pictures are not copied), then, after the answer, the three counts. While the request runs the dialog cannot be dismissed.
 * A failure stays in the dialog as a banner and the copy can be tried again.
 */
export default function CopyMenuDialog({ from, to, onClose }) {
  const { t } = useTranslation();
  const copy = useCopyMenu();
  const result = copy.data;
  const busy = copy.isPending;
  const close = () => {
    if (!busy) onClose();
  };

  if (result) {
    const counts = copyCounts(result);
    return (
      <Sheet
        key="result" /* a new dialog, so focus moves to its button instead of staying on the one that just vanished */
        open
        exit
        onClose={close}
        variant="dialog"
        title={t('ops.outlets.copy.doneTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={close} data-autofocus>
              {t('common.close')}
            </Button>
            <Link to="/admin/menu" className={buttonClass()} onClick={onClose}>
              {t('ops.outlets.copy.viewMenu')}
            </Link>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center gap-4 rounded-2xl bg-brand-soft p-4">
            <Icon3D name="check" size="xl" className="hidden sm:block" />
            <dl className="flex min-w-0 flex-1 divide-x divide-border-soft" aria-hidden="true">
              <Figure value={counts.categories} label={t('ops.outlets.copy.figureCats')} />
              <Figure value={counts.items} label={t('ops.outlets.copy.figureAdded')} />
              <Figure value={counts.skipped} label={t('ops.outlets.copy.figureSkipped')} />
            </dl>
          </div>
          <p role="status" className="sr-only">
            {copySentence(t, result)}
          </p>
          <p className="text-text-2">{copyAddedNothing(result) ? t('ops.outlets.copy.nothingNew') : t('ops.outlets.copy.doneBody', { name: to.name })}</p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      key="ask"
      open
      exit={!busy}
      onClose={close}
      variant="dialog"
      title={t('ops.outlets.copy.title')}
      footer={
        <>
          <Button variant="secondary" onClick={close} data-autofocus>
            {t('common.cancel')}
          </Button>
          <Button loading={busy} onClick={() => copy.mutate(from.id)}>
            {t('ops.outlets.copy.confirm')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-base text-text">{t('ops.outlets.copy.body', { from: from.name, to: to.name })}</p>
        <ul className="space-y-3">
          {RULES.map(([k, art]) => (
            <li key={k} className="flex items-start gap-3">
              <Icon3D name={art} size="md" />
              <p className="min-w-0 flex-1 text-text-2">
                <span className="font-medium text-text">{t(`ops.outlets.copy.rules.${k}.title`)}</span> {t(`ops.outlets.copy.rules.${k}.body`)}
              </p>
            </li>
          ))}
        </ul>
        {copy.isError && <Banner tone="danger">{outletErrorMessage(t, copy.error)}</Banner>}
      </div>
    </Sheet>
  );
}
