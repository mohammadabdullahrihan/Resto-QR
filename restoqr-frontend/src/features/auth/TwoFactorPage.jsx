import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Copy, Printer } from 'lucide-react';
import { Banner, Button, buttonClass, Input, Spinner, toast } from '../../components/ui/index.js';
import { Fallback } from '../../app/lazyPage.jsx';
import { activateTwoFactor, startTwoFactorEnrolment, HOME_BY_ROLE } from '../../lib/auth.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { useAuthStore, isSignedIn } from '../../stores/authStore.js';
import AuthShell from './AuthShell.jsx';

const group = (secret) => secret.match(/.{1,4}/g)?.join(' ') ?? secret;

/** The QR is drawn from the otpauth URI in the browser: the seed never goes to a third-party QR service. */
function useQrImage(uri) {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!uri) return undefined;
    let cancelled = false;
    import('qrcode')
      .then((mod) => (mod.default ?? mod).toDataURL(uri, { margin: 2, width: 224 }))
      .then((url) => !cancelled && setSrc(url))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [uri]);
  return { src, failed };
}

function Scan({ enrolment, onActivated }) {
  const { t } = useTranslation();
  const { src, failed } = useQrImage(enrolment.otpauthUri);
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) {
      setFieldError(t('auth.enroll.invalidFormat'));
      return;
    }
    setFieldError(null);
    setError(null);
    setBusy(true);
    try {
      onActivated(await activateTwoFactor(code));
    } catch (err) {
      setError(errorMessage(t, err));
      setCode('');
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="enroll-step1" className="space-y-3">
        <h2 id="enroll-step1" className="text-xl font-bold">
          {t('auth.enroll.step1')}
        </h2>
        <div className="flex min-h-12 justify-center">
          {src && <img src={src} width={224} height={224} alt={t('auth.enroll.qrAlt')} className="rounded-md" />}
          {!src && !failed && <Spinner />}
        </div>
        {failed && <Banner tone="warning">{t('auth.enroll.qrFailed')}</Banner>}
        <p className="text-sm text-text-2">{t('auth.enroll.manual')}</p>
        <code dir="ltr" className="block select-all break-all rounded-md bg-surface-2 px-3 py-2 text-lg font-medium">
          {group(enrolment.secret)}
        </code>
      </section>

      <form onSubmit={submit} noValidate aria-labelledby="enroll-step2" className="space-y-4">
        <h2 id="enroll-step2" className="text-xl font-bold">
          {t('auth.enroll.step2')}
        </h2>
        <Input
          label={t('auth.enroll.codeLabel')}
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          autoComplete="one-time-code"
          dir="ltr"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))}
          error={fieldError}
          size="lg"
        />
        {error && <Banner tone="danger">{error}</Banner>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {t('auth.enroll.activate')}
        </Button>
      </form>
    </div>
  );
}

function RecoveryCodes({ codes, onContinue }) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(codes.join('\n'));
      toast.success(t('auth.enroll.copied'));
    } catch {
      toast.error(t('auth.enroll.copyFailed'));
    }
  }

  return (
    <div className="space-y-4">
      <Banner tone="warning">{t('auth.enroll.recoveryWarning')}</Banner>
      {/* data-print-codes: printing shows only this list, black on white, two columns, large (index.css). */}
      <ul
        data-print-codes
        aria-label={t('auth.enroll.recoveryList')}
        dir="ltr"
        className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface p-4 print:gap-4 print:p-0"
      >
        {codes.map((c) => (
          <li key={c} className="print:break-inside-avoid">
            <code className="select-all text-lg font-medium print:text-2xl">{c}</code>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button variant="secondary" onClick={copy}>
          <Copy aria-hidden="true" className="size-5" />
          {t('auth.enroll.copy')}
        </Button>
        <Button variant="secondary" onClick={() => window.print()}>
          <Printer aria-hidden="true" className="size-5" />
          {t('auth.enroll.print')}
        </Button>
      </div>
      <label className="flex min-h-11 items-start gap-3 text-base print:hidden">
        <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-1 size-6 shrink-0 accent-primary" />
        <span>{t('auth.enroll.saved')}</span>
      </label>
      <Button size="lg" className="w-full print:hidden" disabled={!saved} onClick={onContinue}>
        {t('auth.enroll.continue')}
      </Button>
    </div>
  );
}

/**
 * `/2fa`: superadmin two-factor enrolment (a limited session with `lim:'2fa'` can only reach this and /auth/me).
 * start → scan the otpauth QR and prove it with a code → the 10 recovery codes, shown once, with a required
 * "I saved them" tick before continuing. Not wrapped in RequireRole (it would bounce the limited session back here).
 */
export default function TwoFactorPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const signedIn = useAuthStore(isSignedIn);
  const status = useAuthStore((s) => s.status);
  const [stage, setStage] = useState('start'); // start | scan | codes
  const [enrolment, setEnrolment] = useState(null);
  const [codes, setCodes] = useState([]);
  const [error, setError] = useState(null);
  const [alreadyOn, setAlreadyOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const heading = useRef(null);

  useEffect(() => {
    if (stage !== 'start') heading.current?.focus();
  }, [stage]);

  if (status === 'loading') return <Fallback />;
  if (!signedIn || !user) return <Navigate to="/login" replace />;
  if (user.role !== 'superadmin') return <Navigate to={HOME_BY_ROLE[user.role]} replace />;

  async function start() {
    setError(null);
    setBusy(true);
    try {
      setEnrolment(await startTwoFactorEnrolment());
      setStage('scan');
    } catch (err) {
      setError(errorMessage(t, err));
      setAlreadyOn(errorCode(err) === 'TWO_FACTOR_ALREADY_ENABLED');
    } finally {
      setBusy(false);
    }
  }

  const title = stage === 'codes' ? t('auth.enroll.recoveryTitle') : t('auth.enroll.title');

  return (
    <AuthShell title={title} intro={stage === 'start' ? t('auth.enroll.intro') : undefined} headingRef={heading}>
      {stage === 'start' && (
        <div className="space-y-4">
          {error && <Banner tone="danger">{error}</Banner>}
          <Button size="lg" className="w-full" loading={busy} onClick={start}>
            {t('auth.enroll.start')}
          </Button>
          {alreadyOn && (
            <Link to={HOME_BY_ROLE.superadmin} className={buttonClass({ variant: 'secondary', size: 'lg', className: 'w-full' })}>
              {t('common.home')}
            </Link>
          )}
        </div>
      )}
      {stage === 'scan' && (
        <Scan
          enrolment={enrolment}
          onActivated={(recovery) => {
            setEnrolment(null); // the seed is not needed any more
            setCodes(recovery);
            setStage('codes');
          }}
        />
      )}
      {stage === 'codes' && <RecoveryCodes codes={codes} onContinue={() => navigate(HOME_BY_ROLE.superadmin, { replace: true })} />}
    </AuthShell>
  );
}
