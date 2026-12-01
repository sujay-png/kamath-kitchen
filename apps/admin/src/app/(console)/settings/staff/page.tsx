'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ChevronLeft, Mail, Phone, Plus, User } from 'lucide-react';
import { ApiRequestError } from '@kfe/api-client';
import { StaffRoleSchema, type StaffMember, type StaffRole } from '@kfe/shared';
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  Input,
  PageHeader,
  Status,
  Switch,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  cn,
} from '@kfe/ui';
import { Field } from '@/components/field-label';
import { useStaff } from '@/components/staff-provider';
import { api } from '@/lib/api';

const ROLES: { value: StaffRole; label: string; help: string }[] = [
  { value: 'owner', label: 'Owner', help: 'Everything, including other owners' },
  { value: 'manager', label: 'Manager', help: 'Everything except changing owners' },
  { value: 'cashier', label: 'Cashier', help: 'Orders, quick bill, customers, menu' },
  { value: 'kitchen', label: 'Kitchen', help: 'Orders board only' },
  { value: 'rider', label: 'Rider', help: 'Delivery app only (coming in P3)' },
];

const errorText = (e: unknown) =>
  e instanceof ApiRequestError ? e.message : 'Something went wrong. Try again.';

export default function StaffPage() {
  const { me } = useStaff();
  const [staff, setStaff] = useState<StaffMember[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setStaff(await api.staff.list());
    } catch (e) {
      setLoadError(errorText(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function update(id: string, patch: { role?: StaffRole; active?: boolean }) {
    setRowError(null);
    try {
      const updated = await api.staff.update(id, patch);
      setStaff((list) => list?.map((s) => (s.id === id ? updated : s)) ?? null);
    } catch (e) {
      setRowError({ id, text: errorText(e) });
    }
  }

  const roleOptions = ROLES.filter((r) => r.value !== 'owner' || me.role === 'owner');

  return (
    <>
      <Link
        href="/settings"
        className="mb-3 inline-flex items-center gap-1 text-[13px] font-medium text-ink-muted hover:text-ink"
      >
        <ChevronLeft className="size-4" /> Settings
      </Link>
      <PageHeader
        title="Staff & roles"
        description="Invite people by email. They get a link to choose a password."
        actions={
          <Button variant="dark" onClick={() => setInviteOpen(true)}>
            <Plus /> Invite staff
          </Button>
        }
      />

      {loadError ? (
        <Card>
          <EmptyState
            title="Could not load staff"
            description={loadError}
            action={<Button onClick={() => void load()}>Try again</Button>}
          />
        </Card>
      ) : !staff ? (
        <Card className="p-6 text-[13px] text-ink-muted">Loading staff…</Card>
      ) : (
        <Table>
          <THead>
            <TR>
              <TH>Name</TH>
              <TH>Role</TH>
              <TH>Access</TH>
              <TH>Status</TH>
            </TR>
          </THead>
          <TBody>
            {staff.map((s) => {
              const isMe = s.id === me.id;
              const locked = isMe || (s.role === 'owner' && me.role !== 'owner');
              return (
                <TR key={s.id}>
                  <TD>
                    <p className="font-semibold">
                      {s.name}
                      {isMe ? <span className="font-normal text-ink-muted"> · you</span> : null}
                    </p>
                    <p className="text-xs text-ink-muted">{s.email ?? s.phone ?? '—'}</p>
                    {rowError?.id === s.id ? (
                      <p role="alert" className="mt-1 text-xs font-medium text-danger">
                        {rowError.text}
                      </p>
                    ) : null}
                  </TD>
                  <TD>
                    {locked ? (
                      <span className="text-[13px]">
                        {ROLES.find((r) => r.value === s.role)?.label}
                      </span>
                    ) : (
                      <RoleSelect
                        value={s.role}
                        options={roleOptions}
                        onChange={(role) => void update(s.id, { role })}
                        label={`Role for ${s.name}`}
                      />
                    )}
                  </TD>
                  <TD>
                    <Switch
                      checked={s.active}
                      disabled={locked}
                      onCheckedChange={(active) => void update(s.id, { active })}
                      label={`Console access for ${s.name}`}
                    />
                  </TD>
                  <TD>
                    {s.active ? (
                      <Status tone="success">Active</Status>
                    ) : (
                      <Status tone="muted">Access off</Status>
                    )}
                  </TD>
                </TR>
              );
            })}
          </TBody>
        </Table>
      )}

      <InviteDrawer
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        roleOptions={roleOptions}
        onInvited={(s) => {
          setStaff((list) => [...(list ?? []), s]);
          setInviteOpen(false);
        }}
      />
    </>
  );
}

function RoleSelect({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: StaffRole;
  options: typeof ROLES;
  onChange: (r: StaffRole) => void;
  label: string;
  className?: string;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(StaffRoleSchema.parse(e.target.value))}
      className={cn(
        'h-8 rounded-md border border-line bg-surface px-2 text-[13px] font-medium text-ink outline-none focus:border-ink',
        className,
      )}
    >
      {options.map((r) => (
        <option key={r.value} value={r.value}>
          {r.label}
        </option>
      ))}
    </select>
  );
}

function InviteDrawer({
  open,
  onClose,
  onInvited,
  roleOptions,
}: {
  open: boolean;
  onClose: () => void;
  onInvited: (s: StaffMember) => void;
  roleOptions: typeof ROLES;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<StaffRole>('cashier');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setName('');
      setEmail('');
      setPhone('');
      setRole('cashier');
      setError(null);
      setFieldErrors({});
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      onInvited(await api.staff.invite({ name, email, phone, role }));
    } catch (err) {
      if (
        err instanceof ApiRequestError &&
        err.code === 'validation_failed' &&
        Array.isArray(err.details)
      ) {
        setFieldErrors(
          Object.fromEntries(
            (err.details as { path: string; message: string }[]).map((d) => [d.path, d.message]),
          ),
        );
      } else {
        setError(errorText(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Invite staff"
      description="They will get an email to set a password."
      width={420}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="dark"
            className="ml-auto"
            type="submit"
            form="invite-form"
            loading={busy}
          >
            Send invite
          </Button>
        </>
      }
    >
      <form id="invite-form" onSubmit={submit} className="flex flex-col gap-4 pt-4" noValidate>
        <Field label="Name" error={fieldErrors['name']}>
          <Input
            leading={<User />}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </Field>
        <Field label="Email" error={fieldErrors['email']}>
          <Input
            leading={<Mail />}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
          />
        </Field>
        <Field label="Phone (optional)" error={fieldErrors['phone']}>
          <Input
            leading={<Phone />}
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
          />
        </Field>
        <Field label="Role" error={fieldErrors['role']}>
          <div className="flex flex-col gap-1.5">
            {roleOptions.map((r) => (
              <label
                key={r.value}
                className={cn(
                  'flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2.5',
                  role === r.value ? 'border-ink' : 'border-line hover:bg-raised',
                )}
              >
                <input
                  type="radio"
                  name="role"
                  value={r.value}
                  checked={role === r.value}
                  onChange={() => setRole(r.value)}
                  className="mt-0.5 accent-ink"
                />
                <span>
                  <span className="block text-[13px] font-semibold">{r.label}</span>
                  <span className="block text-xs text-ink-muted">{r.help}</span>
                </span>
              </label>
            ))}
          </div>
        </Field>
        {error ? (
          <p role="alert" className="text-[13px] font-medium text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Drawer>
  );
}
