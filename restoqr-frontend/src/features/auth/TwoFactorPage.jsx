import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, Copy, Printer } from 'lucide-react';
import { Banner, Button, buttonClass, Icon3D, Input, Spinner, toast } from '../../components/ui/index.js';
import { m, useReducedMotion, SPRING, SPRING_SOFT } from '../../components/motion/index.js';
import AuthSkeleton from './AuthSkeleton.jsx';
import { activateTwoFactor, logout, startTwoFactorEnrolment, HOME_BY_ROLE } from '../../lib/auth.js';
import { errorCode, errorMessage } from '../../lib/errors.js';
import { useAuthStore, isSignedIn } from '../../stores/authStore.js';
import AuthShell from './AuthShell.jsx';
import Enter from './Enter.jsx';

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
          {src && <img src={src} width={224} height={224} alt={t('auth.enroll.qrAlt')} className="rounded-2xl border border-border-soft bg-surface p-1 elevate-soft" />}
          {!src && !failed && <Spinner />}
        </div>
        {failed && <Banner tone="warning">{t('auth.enroll.qrFailed')}</Banner>}
        <p className="text-sm text-text-2">{t('auth.enroll.manual')}</p>
        <code dir="ltr" className="block select-all break-all rounded-2xl bg-surface-2 px-4 py-3 text-lg font-medium">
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
        {error && (
            <Enter>
              <Banner tone="danger">{error}</Banner>
            </Enter>
          )}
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
        className="grid grid-cols-1 gap-2 rounded-3xl border border-border-soft bg-surface-2 p-3 print:grid-cols-2 print:gap-4 print:p-0"
      >
        {codes.map((c) => (
          <li key={c} className="rounded-xl bg-surface px-2 py-2 text-center print:break-inside-avoid print:p-0 print:text-left">
            <code className="select-all whitespace-nowrap text-lg font-medium print:text-2xl">{c}</code>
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

const STEPS = [
  ['start', 'lock', 'auth.enroll.stepStart'],
  ['scan', 'qr', 'auth.enroll.stepScan'],
  ['codes', 'receipt', 'auth.enroll.stepSave'],
];

/** Where the setup stands: three round steps joined by a line that fills as you go (done = green tick that pops in, now = a 3D picture on a brand tile that floats, later = the same picture, faded). The words say the same. */
function Steps({ stage }) {
  const { t } = useTranslation();
  const still = useReducedMotion();
  const at = STEPS.findIndex(([key]) => key === stage);
  return (
    <ol aria-label={t('auth.enroll.stepsList')} className="mb-6 flex">
      {STEPS.map(([key, art, label], i) => (
        <li key={key} aria-current={i === at ? 'step' : undefined} className="relative flex flex-1 flex-col items-center gap-1 text-center">
          {i > 0 && (
            <span aria-hidden="true" className="absolute right-1/2 top-7 h-1 w-full -translate-y-1/2 overflow-hidden rounded-full bg-border-soft">
              <m.span className="block h-full origin-left rounded-full bg-success" initial={false} animate={{ scaleX: i <= at ? 1 : 0 }} transition={{ ...SPRING_SOFT, delay: i <= at ? 0.1 : 0 }} />
            </span>
          )}
          <m.span
            aria-hidden="true"
            className={`relative z-10 flex size-14 items-center justify-center rounded-full ring-4 ring-surface ${i === at ? 'bg-brand-soft' : i < at ? 'bg-success-bg text-success' : 'bg-surface-2'}`}
            initial={false}
            animate={{ scale: i === at ? 1.08 : 1 }}
            transition={SPRING}
          >
            {i < at ? (
              <m.span key="done" initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={SPRING}>
                <Check className="size-6" />
              </m.span>
            ) : (
              <m.span
                className="block"
                animate={i === at && !still ? { y: [0, -3, 0] } : { y: 0 }}
                transition={i === at && !still ? { duration: 3.2, ease: 'easeInOut', repeat: Infinity } : { duration: 0.2 }}
              >
                <Icon3D name={art} size="md" className={i === at ? '' : 'opacity-50 grayscale'} />
              </m.span>
            )}
          </m.span>
          <span className={`text-sm ${i === at ? 'font-bold text-text' : 'text-text-2'}`}>{t(label)}</span>
        </li>
      ))}
    </ol>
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

  if (status === 'loading') return <AuthSkeleton />;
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
    <AuthShell home={false} scene="shield" title={title} intro={stage === 'start' ? t('auth.enroll.intro') : undefined} headingRef={heading}>
      <Steps stage={stage} />
      {stage === 'start' && (
        <div className="space-y-4">
          {error && (
          <Enter>
            <Banner tone="danger">{error}</Banner>
          </Enter>
        )}
          <Button size="lg" className="w-full" loading={busy} onClick={start}>
            {t('auth.enroll.start')}
          </Button>
          {alreadyOn && (
            <Link to={HOME_BY_ROLE.superadmin} className={buttonClass({ variant: 'secondary', size: 'lg', className: 'w-full' })}>
              {t('common.home')}
            </Link>
          )}
          {/* A way out: someone who cannot set this up now (no phone at hand) is not stuck on a page with only one button. */}
          <div className="flex justify-center">
            <Button
              variant="ghost"
              onClick={async () => {
                await logout();
                navigate('/login', { replace: true });
              }}
            >
              {t('common.logout')}
            </Button>
          </div>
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
