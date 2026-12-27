import { useState } from 'react';
import { Check, KeyRound, Lock } from 'lucide-react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Banner, Button, buttonClass, Input, toast } from '../../components/ui/index.js';
import AuthSkeleton from './AuthSkeleton.jsx';
import { changePassword, logout, HOME_BY_ROLE } from '../../lib/auth.js';
import { errorMessage } from '../../lib/errors.js';
import { useAuthStore, isSignedIn } from '../../stores/authStore.js';
import AuthShell from './AuthShell.jsx';
import Enter from './Enter.jsx';
import { MIN_PASSWORD, validatePasswords } from './passwordRules.js';

/** One line of the live checklist under the new-password field: a green tick once it holds, an empty ring until then (the words say the same). */
function Rule({ ok, children }) {
  const { t } = useTranslation();
  return (
    <li className={`flex items-center gap-2 text-sm ${ok ? 'text-text' : 'text-text-2'}`}>
      <span aria-hidden="true" className={`flex size-5 shrink-0 items-center justify-center rounded-full ${ok ? 'bg-success-bg text-success' : 'border border-border-strong bg-surface'}`}>
        {ok && <Check className="size-3" strokeWidth={3} />}
      </span>
      {children}
      <span className="sr-only">{t(ok ? 'auth.changePassword.ruleMet' : 'auth.changePassword.ruleOpen')}</span>
    </li>
  );
}

/**
 * `/change-password`: the one screen a limited session (`limited: 'password'`, i.e. a temporary password) can reach.
 * Deliberately not wrapped in RequireRole, which would send that session straight back here.
 */
export default function ChangePasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const signedIn = useAuthStore(isSignedIn);
  const status = useAuthStore((s) => s.status);
  const forced = useAuthStore((s) => s.limited === 'password' || s.user?.mustChangePassword === true);
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (status === 'loading') return <AuthSkeleton />;
  if (!signedIn || !user) return <Navigate to="/login" replace />;

  const set = (k) => (e) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((prev) => ({ ...prev, [k]: undefined }));
  };
  const message = (k) => (errors[k] ? t(errors[k], { count: MIN_PASSWORD }) : undefined);

  async function submit(e) {
    e.preventDefault();
    setError(null);
    const found = validatePasswords(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const updated = await changePassword(form.current, form.next);
      toast.success(t('auth.changePassword.done'));
      navigate(HOME_BY_ROLE[updated.role], { replace: true });
    } catch (err) {
      setError(errorMessage(t, err));
      setBusy(false);
    }
  }

  return (
    <AuthShell home={false} scene="lock" title={t('auth.changePassword.title')} intro={t(forced ? 'auth.changePassword.introForced' : 'auth.changePassword.intro')}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <Input
          icon={Lock}
          label={t('auth.changePassword.current')}
          type="password"
          autoComplete="current-password"
          required
          value={form.current}
          onChange={set('current')}
          error={message('current')}
          size="lg"
        />
        <Input
          icon={KeyRound}
          label={t('auth.changePassword.next')}
          type="password"
          autoComplete="new-password"
          required
          value={form.next}
          onChange={set('next')}
          error={message('next')}
          size="lg"
        />
        <Input
          icon={KeyRound}
          label={t('auth.changePassword.confirm')}
          type="password"
          autoComplete="new-password"
          required
          value={form.confirm}
          onChange={set('confirm')}
          error={message('confirm')}
          size="lg"
        />
        <ul aria-label={t('auth.changePassword.rulesList')} className="space-y-1 rounded-2xl bg-surface-2 p-3">
          <Rule ok={form.next.length >= MIN_PASSWORD}>{t('auth.changePassword.ruleLength', { count: MIN_PASSWORD })}</Rule>
          <Rule ok={form.next.length > 0 && form.next !== form.current}>{t('auth.changePassword.ruleDifferent')}</Rule>
          <Rule ok={form.confirm.length > 0 && form.confirm === form.next}>{t('auth.changePassword.ruleMatch')}</Rule>
        </ul>

        {error && (
          <Enter>
            <Banner tone="danger">{error}</Banner>
          </Enter>
        )}

        <Button type="submit" size="lg" className="w-full" loading={busy}>
          {t('auth.changePassword.submit')}
        </Button>
      </form>

      <div className="mt-4 flex flex-wrap gap-2">
        {!forced && (
          <Link to={HOME_BY_ROLE[user.role]} className={buttonClass({ variant: 'ghost' })}>
            {t('common.cancel')}
          </Link>
        )}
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
    </AuthShell>
  );
}
