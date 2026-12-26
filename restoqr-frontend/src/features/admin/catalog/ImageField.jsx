import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, X } from 'lucide-react';
import { Banner, Button, cx } from '../../../components/ui/index.js';
import { errorCode, errorMessage } from '../../../lib/errors.js';
import { ACCEPT_ATTR, UploadError, uploadMenuImage } from './upload.js';
import Thumb from './Thumb.jsx';

/**
 * Item photo: choose -> resize -> sign -> upload with progress (A2). `value` is the saved image object (or null);
 * `onChange(image | null)` hands back the new one; `onBusyChange(true|false)` lets the form block Save mid-upload.
 * When the server has no Cloudinary configured the picker is replaced by a note: the item can be saved without a photo.
 * Reused for the restaurant logo (A9): pass `upload={uploadLogoImage}`, its own strings (`i18nKey`: label, previewAlt,
 * choose, replace, remove, hint, preparing, uploading, errors.*), `fit="contain"` and a `previewClassName`.
 */
export default function ImageField({
  value,
  onChange,
  onBusyChange,
  disabled = false,
  upload = uploadMenuImage,
  i18nKey = 'catalog.image',
  fit = 'cover',
  previewClassName = 'aspect-4/3 w-full max-w-xs',
}) {
  const { t } = useTranslation();
  const picker = useRef(null);
  const controller = useRef(null);
  const [phase, setPhase] = useState(null); // null | 'preparing' | 'uploading'
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const [failedFile, setFailedFile] = useState(null); // kept so Retry does not ask for the file again

  useEffect(() => () => controller.current?.abort(), []);

  async function start(file) {
    setFailedFile(null);
    setError(null);
    setProgress(0);
    const ctl = new AbortController();
    controller.current = ctl;
    onBusyChange?.(true);
    try {
      onChange(await upload(file, { signal: ctl.signal, onPhase: setPhase, onProgress: setProgress }));
    } catch (err) {
      if (err instanceof UploadError) {
        if (err.code !== 'ABORT') {
          setError(t(`${i18nKey}.errors.${err.code}`));
          if (err.code !== 'TYPE') setFailedFile(file);
        }
      } else if (errorCode(err) === 'UPLOADS_NOT_CONFIGURED') {
        setUnavailable(true);
      } else {
        setError(errorMessage(t, err));
        setFailedFile(file);
      }
    } finally {
      controller.current = null;
      setPhase(null);
      onBusyChange?.(false);
    }
  }

  function picked(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // choosing the same file again must fire change again
    if (file) start(file);
  }

  const working = phase !== null;
  const empty = !value && !working;
  // The empty frame keeps the preview's size but draws its own radius and border.
  const frameClass = previewClassName
    .split(' ')
    .filter((c) => !/^(border|rounded)/.test(c))
    .join(' ');
  const label = t(`${i18nKey}.label`);
  return (
    <div role="group" aria-label={label} className="space-y-3">
      <p className="text-sm font-medium text-text">{label}</p>
      {unavailable ? (
        <Banner tone="warning">{t('errors.UPLOADS_NOT_CONFIGURED')}</Banner>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <input ref={picker} type="file" accept={ACCEPT_ATTR} hidden data-testid="image-input" onChange={picked} />
            {empty ? (
              // No photo yet: the empty frame is itself the button, so adding one is the obvious thing to do.
              <button
                type="button"
                disabled={disabled}
                onClick={() => picker.current?.click()}
                className={cx(
                  'flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-edge bg-brand-soft p-4 text-center text-brand-soft-fg transition-ui hover:bg-brand-soft-2 disabled:cursor-not-allowed disabled:opacity-50',
                  frameClass,
                )}
              >
                <ImagePlus aria-hidden="true" className="size-8" strokeWidth={1.75} />
                <span className="type-label">{t(`${i18nKey}.choose`)}</span>
              </button>
            ) : (
              <Thumb image={value} size={480} fit={fit} alt={value ? t(`${i18nKey}.previewAlt`) : ''} className={previewClassName} />
            )}
            <div className="flex flex-wrap gap-2">
              {!empty && (
                <Button variant="secondary" disabled={disabled || working} onClick={() => picker.current?.click()}>
                  <ImagePlus aria-hidden="true" className="size-5" />
                  {value ? t(`${i18nKey}.replace`) : t(`${i18nKey}.choose`)}
                </Button>
              )}
              {value && !working && (
                <Button variant="ghost" disabled={disabled} onClick={() => onChange(null)}>
                  <X aria-hidden="true" className="size-5" />
                  {t(`${i18nKey}.remove`)}
                </Button>
              )}
              {working && (
                <Button variant="ghost" onClick={() => controller.current?.abort()}>
                  {t('common.cancel')}
                </Button>
              )}
            </div>
          </div>
          <p className="text-sm text-text-2">{t(`${i18nKey}.hint`)}</p>
        </>
      )}

      {working && (
        <div role="status" className="space-y-1">
          <p className="text-sm text-text">{phase === 'preparing' ? t(`${i18nKey}.preparing`) : t(`${i18nKey}.uploading`, { percent: progress })}</p>
          <progress className="h-2 w-full accent-primary" max={100} value={phase === 'uploading' ? progress : undefined} aria-label={label} />
        </div>
      )}
      {error && (
        <Banner
          tone="danger"
          action={
            failedFile && (
              <Button variant="secondary" onClick={() => start(failedFile)}>
                {t('common.retry')}
              </Button>
            )
          }
        >
          {error}
        </Banner>
      )}
    </div>
  );
}
