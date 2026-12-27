import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Copy, KeyRound, Pencil, UserCheck, UserPlus, UserX } from 'lucide-react';
import PageHeader from '../../../components/PageHeader.jsx';
import { useAuthStore } from '../../../stores/authStore.js';
import { useOnline } from '../../../lib/syncQueue.js';
import { ROLES } from '../../../lib/enums.js';
import { errorCode, errorMessage, fieldErrors } from '../../../lib/errors.js';
import { formatDateTime } from '../../../lib/format.js';
import { Avatar, Badge, Banner, Button, ConfirmDialog, EmptyState, Illustration, Input, Select, Sheet, toast } from '../../../components/ui/index.js';
import ResponsiveList from '../ResponsiveList.jsx';
import { ROLE_LOOK } from '../tiles.jsx';
import { itemsOf, useCreateUser, useResetPin, useSetUserActive, useUpdateUser, useUsers } from './api.js';
import { isPin, randomPin } from './helpers.js';
import { LoadMore, QueryError } from './parts.jsx';

const TENANT_ROLES = ROLES.filter((r) => r !== 'superadmin');
const PIN_ROLES = ['waiter', 'kitchen']; // sign in with a PIN; the PIN is what the owner hands over
const APPROVER_ROLES = ['owner', 'manager']; // sign in by email; an optional PIN approves refunds
// A role can only be changed inside its login group: PIN staff (waiter/kitchen) or email staff (cashier/manager).
// The owner's role is fixed. The server enforces the same rules.
const ROLE_GROUPS = [PIN_ROLES, ['cashier', 'manager']];
const rolesFor = (role) => ROLE_GROUPS.find((g) => g.includes(role)) ?? [];
const usesPin = (role) => PIN_ROLES.includes(role) || APPROVER_ROLES.includes(role);

/** Generic per-field message: the server's own text is English, so only the field name is used. */
function validationErrors(t, err) {
  return Object.fromEntries(Object.keys(fieldErrors(err)).map((k) => [k, t('errors.VALIDATION_ERROR')]));
}

/**
 * A PIN the owner will hand to someone (waiter/kitchen: shown, with a generator) or an approval PIN
 * (owner/manager: masked, never shown again).
 */
function PinField({ role, value, onChange, error, optional = false }) {
  const { t } = useTranslation();
  const handover = PIN_ROLES.includes(role);
  return (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <Input
          label={handover ? t('ops.staff.pinLabel') : optional ? t('ops.staff.approvalPinOptional') : t('ops.staff.approvalPin')}
          hint={handover ? t('ops.staff.pinHint') : t('ops.staff.approvalPinHint')}
          type={handover ? 'text' : 'password'}
          inputMode="numeric"
          maxLength={6}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
          error={error}
        />
      </div>
      {handover && (
        <Button variant="secondary" onClick={() => onChange(randomPin())}>
          {t('ops.staff.generate')}
        </Button>
      )}
    </div>
  );
}

/** Shown exactly once: the password or PIN is only in this component's props until the sheet closes. */
function SecretSheet({ secret, onDone }) {
  const { t } = useTranslation();
  const [nudge, setNudge] = useState(false);
  const doneRef = useRef(null);

  // Closing (X, Esc, scrim) does not discard the secret: tell the owner to copy it first and put focus on 'Done'.
  useEffect(() => {
    if (nudge) doneRef.current?.focus();
  }, [nudge]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret.value);
      toast.success(t('ops.staff.copied'));
    } catch {
      toast.error(t('ops.staff.copyFailed'));
    }
  }

  return (
    <Sheet
      open
      variant="dialog"
      onClose={() => setNudge(true)}
      title={secret.kind === 'password' ? t('ops.staff.secret.passwordTitle') : t('ops.staff.secret.pinTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={copy}>
            <Copy aria-hidden="true" className="size-5" />
            {t('ops.staff.copy')}
          </Button>
          <Button ref={doneRef} data-autofocus onClick={onDone}>
            {t('ops.staff.secret.done')}
          </Button>
        </>
      }
    >
      <Banner tone={nudge ? 'danger' : 'warning'}>{t('ops.staff.secret.once')}</Banner>
      {nudge && (
        <p role="alert" className="mt-3 text-base font-medium text-danger">
          {t('ops.staff.secret.copyFirst')}
        </p>
      )}
      <dl className="mt-4 space-y-3">
        <div>
          <dt className="text-sm text-text-2">{t('ops.staff.col.name')}</dt>
          <dd className="text-lg font-medium">{secret.name}</dd>
        </div>
        {secret.email && (
          <div>
            <dt className="text-sm text-text-2">{t('ops.staff.email')}</dt>
            <dd dir="ltr" className="text-lg">
              {secret.email}
            </dd>
          </div>
        )}
        <div>
          <dt className="text-sm text-text-2">{secret.kind === 'password' ? t('ops.staff.secret.password') : t('ops.staff.secret.pin')}</dt>
          <dd dir="ltr" className="select-all rounded-md bg-surface-2 p-3 text-center text-2xl font-bold tabular-nums">
            {secret.value}
          </dd>
        </div>
      </dl>
      {secret.kind === 'password' && <p className="mt-3 text-sm text-text-2">{t('ops.staff.secret.mustChange')}</p>}
    </Sheet>
  );
}

function CreateSheet({ onClose, onCreated }) {
  const { t } = useTranslation();
  const create = useCreateUser();
  const [form, setForm] = useState({ name: '', role: 'waiter', email: '', pin: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);

  const needsEmail = !PIN_ROLES.includes(form.role);
  const pinRequired = PIN_ROLES.includes(form.role);
  const hasPin = usesPin(form.role);
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  async function submit() {
    const next = {};
    if (!form.name.trim()) next.name = t('ops.staff.required');
    if (needsEmail && !/^\S+@\S+\.\S+$/.test(form.email.trim())) next.email = t('ops.staff.emailInvalid');
    if (hasPin && (pinRequired || form.pin) && !isPin(form.pin)) next.pin = t('ops.staff.pinInvalid');
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;

    try {
      const res = await create.mutateAsync({
        name: form.name.trim(),
        role: form.role,
        ...(needsEmail && { email: form.email.trim() }),
        ...(hasPin && form.pin && { pin: form.pin }),
      });
      onCreated({ user: res.user, temporaryPassword: res.temporaryPassword, pin: pinRequired ? form.pin : null, approvalPinSet: !pinRequired && !!form.pin });
    } catch (err) {
      const code = errorCode(err);
      if (code === 'DUPLICATE') setErrors({ email: t('ops.staff.emailTaken') });
      else if (code === 'PIN_IN_USE') setErrors({ pin: t('errors.PIN_IN_USE') });
      else {
        const fields = code === 'VALIDATION_ERROR' ? validationErrors(t, err) : {};
        setErrors(fields);
        if (!Object.keys(fields).length) setFormError(errorMessage(t, err));
      }
    }
  }

  return (
    <Sheet
      open
      exit
      onClose={onClose}
      variant="dialog"
      dirty={!!(form.name || form.email || form.pin)}
      title={t('ops.staff.addTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={create.isPending} onClick={submit}>
            {t('ops.staff.create')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input label={t('ops.staff.col.name')} value={form.name} maxLength={100} onChange={(e) => set('name')(e.target.value)} error={errors.name} data-autofocus />
        <Select
          label={t('ops.staff.col.role')}
          value={form.role}
          onChange={(e) => setForm((f) => ({ ...f, role: e.target.value, pin: '' }))}
          hint={needsEmail ? t('ops.staff.emailRoleHint') : t('ops.staff.pinRoleHint')}
        >
          {TENANT_ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </Select>
        {needsEmail && (
          <Input label={t('ops.staff.email')} type="email" autoComplete="off" dir="ltr" value={form.email} onChange={(e) => set('email')(e.target.value)} error={errors.email} />
        )}
        {hasPin && <PinField role={form.role} value={form.pin} onChange={set('pin')} error={errors.pin} optional={!pinRequired} />}
        {formError && <Banner tone="danger">{formError}</Banner>}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      </form>
    </Sheet>
  );
}

function ResetPinSheet({ user, onClose, onDone }) {
  const { t } = useTranslation();
  const reset = useResetPin();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(null);
  const [formError, setFormError] = useState(null);

  async function submit() {
    setFormError(null);
    if (!isPin(pin)) {
      setError(t('ops.staff.pinInvalid'));
      return;
    }
    setError(null);
    try {
      await reset.mutateAsync({ id: user.id, pin });
      onDone({ user, pin });
    } catch (err) {
      if (errorCode(err) === 'PIN_IN_USE') setError(t('errors.PIN_IN_USE'));
      else setFormError(errorMessage(t, err));
    }
  }

  return (
    <Sheet
      open
      exit
      onClose={onClose}
      variant="dialog"
      dirty={!!pin}
      title={t(PIN_ROLES.includes(user.role) ? 'ops.staff.resetTitle' : 'ops.staff.setApprovalTitle', { name: user.name })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={reset.isPending} onClick={submit}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <PinField role={user.role} value={pin} onChange={setPin} error={error} />
        {formError && <Banner tone="danger">{formError}</Banner>}
      </form>
    </Sheet>
  );
}

/** A8 edit: name, and the role within the same login group. Only what changed is sent. */
function EditSheet({ user, onClose, onSaved }) {
  const { t } = useTranslation();
  const update = useUpdateUser();
  const [name, setName] = useState(user.name);
  const [role, setRole] = useState(user.role);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);

  const roles = rolesFor(user.role);
  const roleFixed = roles.length === 0; // the owner
  const dirty = name.trim() !== user.name || role !== user.role;

  async function submit() {
    const next = {};
    if (!name.trim()) next.name = t('ops.staff.required');
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;
    if (!dirty) {
      toast.info(t('ops.staff.nothingChanged'));
      return;
    }
    try {
      await update.mutateAsync({ id: user.id, ...(name.trim() !== user.name && { name: name.trim() }), ...(role !== user.role && { role }) });
      onSaved(name.trim());
    } catch (err) {
      const code = errorCode(err);
      const fields = code === 'VALIDATION_ERROR' ? validationErrors(t, err) : {};
      setErrors(fields);
      if (!Object.keys(fields).length) setFormError(errorMessage(t, err));
    }
  }

  return (
    <Sheet
      open
      exit
      onClose={onClose}
      variant="dialog"
      dirty={dirty}
      title={t('ops.staff.editTitle', { name: user.name })}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={update.isPending} onClick={submit}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input label={t('ops.staff.col.name')} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} error={errors.name} data-autofocus />
        <Select
          label={t('ops.staff.col.role')}
          value={role}
          disabled={roleFixed}
          onChange={(e) => setRole(e.target.value)}
          error={errors.role}
          hint={roleFixed ? t('ops.staff.ownerRoleFixed') : PIN_ROLES.includes(user.role) ? t('ops.staff.roleHintPin') : t('ops.staff.roleHintEmail')}
        >
          {(roleFixed ? [user.role] : roles).map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </Select>
        {role !== user.role && <Banner tone="warning">{t('ops.staff.roleChangeWarning')}</Banner>}
        {formError && <Banner tone="danger">{formError}</Banner>}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      </form>
    </Sheet>
  );
}

function ActiveChip({ active }) {
  const { t } = useTranslation();
  return (
    <Badge tone={active ? 'success' : 'neutral'} dot>
      {active ? t('ops.staff.active') : t('ops.staff.inactive')}
    </Badge>
  );
}

// A tone and an icon per role (the same ones colour the avatar): the word always says it too.
function RoleBadge({ role }) {
  const { t } = useTranslation();
  const look = ROLE_LOOK[role];
  return (
    <Badge tone={look?.tone ?? 'neutral'} icon={look?.icon}>
      {t(`roles.${role}`)}
    </Badge>
  );
}

const lastLogin = (t, u) => (u.lastLoginAt ? t('ops.staff.lastLoginAt', { when: formatDateTime(u.lastLoginAt) }) : t('ops.staff.neverLoggedIn'));

export default function StaffPage() {
  const { t } = useTranslation();
  const online = useOnline();
  const me = useAuthStore((s) => s.user?.id);
  const [filter, setFilter] = useState({ role: '', active: '' });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);
  const [resetting, setResetting] = useState(null);
  const [deactivating, setDeactivating] = useState(null);
  const [secret, setSecret] = useState(null);

  const list = useUsers({ role: filter.role || undefined, active: filter.active || undefined });
  const setActive = useSetUserActive();
  const rows = itemsOf(list);

  function created({ user, temporaryPassword, pin, approvalPinSet }) {
    setCreating(false);
    if (temporaryPassword) setSecret({ kind: 'password', name: user.name, email: user.email, value: temporaryPassword });
    else if (pin) setSecret({ kind: 'pin', name: user.name, value: pin });
    else toast.success(t('ops.staff.createdToast', { name: user.name }));
    if (approvalPinSet) toast.success(t('ops.staff.approvalPinSet'));
  }

  function pinDone({ user, pin }) {
    setResetting(null);
    if (PIN_ROLES.includes(user.role)) setSecret({ kind: 'pin', name: user.name, value: pin });
    else toast.success(t('ops.staff.approvalPinSet')); // an approval PIN is never shown again
  }

  async function toggle(user, active) {
    try {
      await setActive.mutateAsync({ id: user.id, active });
      toast.success(t(active ? 'ops.staff.reactivatedToast' : 'ops.staff.deactivatedToast', { name: user.name }));
    } catch (err) {
      toast.error(errorMessage(t, err));
    } finally {
      setDeactivating(null);
    }
  }

  const columns = [
    {
      key: 'name',
      header: t('ops.staff.col.name'),
      render: (u) => (
        <div className="flex items-center gap-3 py-2">
          <Avatar name={u.name} tone={ROLE_LOOK[u.role]?.tone} />
          <div className="min-w-0">
            <p>{u.name}</p>
            {u.email && (
              <p dir="ltr" className="text-sm font-normal text-text-2">
                {u.email}
              </p>
            )}
          </div>
        </div>
      ),
    },
    { key: 'role', header: t('ops.staff.col.role'), render: (u) => <RoleBadge role={u.role} /> },
    { key: 'active', header: t('ops.staff.col.status'), render: (u) => <ActiveChip active={u.isActive} /> },
    {
      key: 'pin',
      header: t('ops.staff.col.pin'),
      render: (u) => (usesPin(u.role) ? (u.hasPin ? t('ops.staff.pinSet') : t('ops.staff.pinNotSet')) : '\u2014'),
    },
    { key: 'lastLoginAt', header: t('ops.staff.col.lastLogin'), render: (u) => (u.lastLoginAt ? formatDateTime(u.lastLoginAt) : t('ops.staff.never')) },
  ];

  // The buttons of one row: cells in the table (md and up), a full-width row of 48 px buttons in a phone card.
  const rowActions = (u, btn) => (
    <>
      <Button {...btn} variant="secondary" disabled={!online} onClick={() => setEditing(u)} aria-label={`${t('common.edit')}: ${u.name}`}>
        <Pencil aria-hidden="true" className="size-4" />
        {t('common.edit')}
      </Button>
      {usesPin(u.role) && u.isActive && (
        <Button {...btn} variant="soft" disabled={!online} onClick={() => setResetting(u)}>
          <KeyRound aria-hidden="true" className="size-4" />
          {PIN_ROLES.includes(u.role) ? t('ops.staff.resetPin') : t('ops.staff.setApprovalPin')}
        </Button>
      )}
      {u.isActive ? (
        <Button {...btn} variant="secondary" disabled={!online} onClick={() => setDeactivating(u)} aria-label={`${t('ops.staff.deactivate')}: ${u.name}`}>
          <UserX aria-hidden="true" className="size-4" />
          {t('ops.staff.deactivate')}
        </Button>
      ) : (
        <Button {...btn} variant="soft" disabled={!online} onClick={() => toggle(u, true)} aria-label={`${t('ops.staff.reactivate')}: ${u.name}`}>
          <UserCheck aria-hidden="true" className="size-4" />
          {t('ops.staff.reactivate')}
        </Button>
      )}
    </>
  );

  // Top of a phone card: who, role, state, and the two facts a table shows in separate columns.
  const staffCard = (u) => (
    <div className="space-y-3">
      <div className="flex items-start gap-3">
        <Avatar name={u.name} size="lg" tone={ROLE_LOOK[u.role]?.tone} className={u.isActive ? undefined : 'opacity-60'} />
        <div className="min-w-0 flex-1">
          <p className="type-subheading">{u.name}</p>
          {u.email && (
            <p dir="ltr" className="break-all text-sm text-text-2">
              {u.email}
            </p>
          )}
          <p className="mt-1 flex flex-wrap items-center gap-2">
            <RoleBadge role={u.role} />
            <ActiveChip active={u.isActive} />
          </p>
        </div>
      </div>
      <div className="space-y-1 rounded-xl bg-surface-2 p-3 text-sm text-text-2">
        <p className="flex items-center gap-2">
          <Clock aria-hidden="true" className="size-4 shrink-0" />
          <span>{lastLogin(t, u)}</span>
        </p>
        {usesPin(u.role) && (
          <p className="flex items-center gap-2">
            <KeyRound aria-hidden="true" className="size-4 shrink-0" />
            <span>{u.hasPin ? t('ops.staff.pinSet') : t('ops.staff.pinNotSet')}</span>
          </p>
        )}
      </div>
    </div>
  );

  return (
    <section>
      <PageHeader
        title={t('ops.staff.title')}
        actions={
          <Button size="lg" disabled={!online} onClick={() => setCreating(true)}>
            <UserPlus aria-hidden="true" className="size-5" />
            {t('ops.staff.add')}
          </Button>
        }
      />
      {!online && (
        <Banner tone="warning" className="mb-4">
          {t('offline.needsInternet')}
        </Banner>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Select label={t('ops.staff.col.role')} value={filter.role} onChange={(e) => setFilter((f) => ({ ...f, role: e.target.value }))}>
          <option value="">{t('ops.staff.allRoles')}</option>
          {TENANT_ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </Select>
        <Select label={t('ops.staff.col.status')} value={filter.active} onChange={(e) => setFilter((f) => ({ ...f, active: e.target.value }))}>
          <option value="">{t('ops.staff.allStatuses')}</option>
          <option value="true">{t('ops.staff.active')}</option>
          <option value="false">{t('ops.staff.inactive')}</option>
        </Select>
      </div>

      {list.isError && <QueryError className="mb-4" error={list.error} onRetry={() => list.refetch()} />}
      {(!list.isError || rows.length > 0) && (
        <ResponsiveList
          caption={t('ops.staff.title')}
          columns={columns}
          actionsHeader={t('ops.staff.col.actions')}
          actions={rowActions}
          card={staffCard}
          cardsOnly
          rows={rows}
          loading={list.isPending}
          empty={
            <EmptyState
              illustration={<Illustration name="table" />}
              boxed
              title={t('ops.staff.empty')}
              action={
                <Button disabled={!online} onClick={() => setCreating(true)}>
                  {t('ops.staff.add')}
                </Button>
              }
            />
          }
        />
      )}
      <LoadMore query={list} />

      {creating && <CreateSheet onClose={() => setCreating(false)} onCreated={created} />}
      {editing && (
        <EditSheet
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={(name) => {
            setEditing(null);
            toast.success(t('ops.staff.updatedToast', { name }));
          }}
        />
      )}
      {resetting && <ResetPinSheet user={resetting} onClose={() => setResetting(null)} onDone={pinDone} />}
      {secret && <SecretSheet secret={secret} onDone={() => setSecret(null)} />}
      <ConfirmDialog
        open={!!deactivating}
        tone="danger"
        busy={setActive.isPending}
        title={t('ops.staff.deactivateTitle', { name: deactivating?.name ?? '' })}
        body={deactivating?.id === me ? t('ops.staff.deactivateSelf') : t('ops.staff.deactivateBody')}
        confirmLabel={t('ops.staff.deactivate')}
        onConfirm={() => toggle(deactivating, false)}
        onCancel={() => setDeactivating(null)}
      />
    </section>
  );
}
