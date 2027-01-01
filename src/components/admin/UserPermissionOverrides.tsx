import {
  PERMISSION_DEFINITIONS,
  getPermissionDefinition,
  type PermissionKey,
} from '@/lib/permissions';
import type { Role } from '@/lib/validations';
import type { UserPermissionOverrideView } from '@/lib/permission-service';
import { formatDateTime } from '@/lib/format';
import { setUserPermissionOverrideAction } from '@/app/[locale]/(admin)/admin/actions';

type Props = {
  userId: string;
  targetRole: Role;
  overrides: UserPermissionOverrideView[];
  effectiveCount: number;
  isTargetSystemAdmin: boolean;
  isSelf: boolean;
  canAssign: boolean;
  canRevoke: boolean;
  /** Computed server-side from actor rights and target role. */
  availablePermissions: PermissionKey[];
};

/** Per-user GRANT/DENY overrides with expiry and mandatory reason. */
export default function UserPermissionOverrides({
  userId,
  targetRole,
  overrides,
  effectiveCount,
  isTargetSystemAdmin,
  isSelf,
  canAssign,
  canRevoke,
  availablePermissions,
}: Props) {
  const canEdit =
    !isSelf &&
    !isTargetSystemAdmin &&
    availablePermissions.length > 0 &&
    (canAssign || canRevoke);

  return (
    <div className="mt-5 border-t border-zinc-800 pt-4">
      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
        Individuelle Berechtigungen
      </h3>
      <p className="mt-2 text-xs text-zinc-500">
        Effektive Rechte: {effectiveCount} von {PERMISSION_DEFINITIONS.length}. Overrides wirken
        zusätzlich zum Rollenbündel der Zielrolle {targetRole}; DENY gewinnt, abgelaufene Overrides
        werden ignoriert.
      </p>

      {isTargetSystemAdmin ? (
        <p className="mt-2 rounded-lg border border-rose-500/20 bg-rose-500/[0.06] p-2 text-xs text-rose-200">
          Systemadministratoren halten immer alle Rechte; Overrides sind nicht möglich.
        </p>
      ) : isSelf ? (
        <p className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/[0.06] p-2 text-xs text-amber-200">
          Eigene Berechtigungen können nicht geändert werden.
        </p>
      ) : null}

      {overrides.length === 0 ? (
        <p className="mt-2 text-xs text-zinc-400">Keine individuellen Overrides.</p>
      ) : (
        <ul className="mt-2 divide-y divide-zinc-800 text-xs">
          {overrides.map((override) => (
            <li key={override.id} className="py-1.5">
              <span className="font-mono text-zinc-200">{override.permissionKey}</span>{' '}
              <span className={override.effect === 'GRANT' ? 'text-emerald-300' : 'text-rose-300'}>
                {override.effect}
              </span>
              {override.expiresAt
                ? ` · bis ${formatDateTime(override.expiresAt) ?? '—'}`
                : ' · unbefristet'}
              {override.reason ? ` · ${override.reason}` : null}
            </li>
          ))}
        </ul>
      )}

      {canEdit ? (
        <form action={setUserPermissionOverrideAction} className="mt-3 space-y-2">
          <input type="hidden" name="userId" value={userId} />
          <label htmlFor="override-permission" className="block text-xs text-zinc-400">
            Berechtigung
          </label>
          <select
            id="override-permission"
            name="permissionKey"
            required
            defaultValue=""
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
          >
            <option value="" disabled>
              Bitte wählen
            </option>
            {availablePermissions.map((key) => {
              const definition = getPermissionDefinition(key);
              return (
                <option key={key} value={key}>
                  {key} – {definition?.description ?? ''}
                </option>
              );
            })}
          </select>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor="override-effect" className="block text-xs text-zinc-400">
                Wirkung
              </label>
              <select
                id="override-effect"
                name="effect"
                defaultValue={canAssign ? 'GRANT' : 'DENY'}
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
              >
                {canAssign && <option value="GRANT">GRANT (erteilen)</option>}
                {canRevoke && <option value="DENY">DENY (verweigern)</option>}
                {canRevoke && <option value="NONE">NONE (Override entfernen)</option>}
              </select>
            </div>
            <div>
              <label htmlFor="override-expires" className="block text-xs text-zinc-400">
                Ablauf (optional)
              </label>
              <input
                id="override-expires"
                name="expiresAt"
                type="datetime-local"
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
              />
            </div>
          </div>
          <label htmlFor="override-reason" className="block text-xs text-zinc-400">
            Grund (mindestens 3 Zeichen, wird auditiert)
          </label>
          <textarea
            id="override-reason"
            name="reason"
            required
            minLength={3}
            maxLength={500}
            rows={2}
            className="w-full resize-none rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-colors hover:bg-zinc-800"
          >
            Override speichern
          </button>
        </form>
      ) : null}
    </div>
  );
}
