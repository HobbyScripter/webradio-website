/**
 * Central management of versioned legal documents.
 *
 * Each row in `LegalDocument` is one version. Drafts are never public; only the
 * latest published version of a given type is returned to the public pages.
 */
import type * as DbModule from './db';
import { DEFAULT_LOCALE, type Locale } from '@/i18n/config';
import { localizeRecord } from './content-translations';
import type { Role } from './validations';
import { findLegalContentProblems } from './legal-template';
import { isAccountAccessible } from './roles';
import { describeErrorChain } from './db-error-diagnostics';

/**
 * Thrown when published legal documents cannot be read because the database
 * failed. Callers must show an error state; they must never present the
 * built-in code template as if no published document existed.
 */
export class LegalDocumentUnavailableError extends Error {
  constructor() {
    super('Das veröffentlichte Rechtstext-Dokument konnte nicht geladen werden.');
    this.name = 'LegalDocumentUnavailableError';
  }
}

/** Safe, secret-free log entry: error class names and codes only, no message. */
function logLegalReadFailure(type: LegalDocumentType, error: unknown): void {
  console.error(
    `[legal-document:getPublished:${type}] database failure`,
    describeErrorChain(error),
  );
}

async function getDb(): Promise<typeof DbModule.db> {
  const mod = await import('./db');
  return mod.db;
}

type Transaction = Parameters<Parameters<typeof DbModule.db['transaction']>[0]>[0];

/**
 * Distinct advisory-lock namespace for legal document writes. It must not be
 * shared with report locks (864201503) or other advisory-lock users.
 */
export const LEGAL_DOCUMENT_LOCK_NAMESPACE = 864201504;

/**
 * Serialises every write for one legal document type inside the current
 * transaction. Version numbering, archiving and publication therefore cannot
 * interleave, and at most one version per type stays PUBLISHED.
 */
async function lockLegalDocumentType(tx: Transaction, type: LegalDocumentType): Promise<void> {
  await tx.execute(
    tx.raw.sql`SELECT pg_advisory_xact_lock(${LEGAL_DOCUMENT_LOCK_NAMESPACE}, hashtext(${type}))`
      .affectedCount()
      .build(),
  );
}

export type LegalDocumentType = 'IMPRESSUM' | 'DATENSCHUTZ' | 'NUTZUNGSBEDINGUNGEN';
export type LegalDocumentStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export type LegalDocumentVersion = {
  id: string;
  type: LegalDocumentType;
  versionNumber: number;
  title: string | null;
  content: string;
  changeDescription: string | null;
  status: LegalDocumentStatus;
  requiresConsent: boolean;
  createdBy: string | null;
  publishedBy: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  /** True when an approved translation replaced title or content. */
  translated?: boolean;
};

export type RequestMeta = { ipAddress?: string | null; userAgent?: string | null };

function toVersion(row: {
  id: string;
  type: LegalDocumentType;
  versionNumber: number;
  title: string | null;
  content: string;
  changeDescription: string | null;
  status: LegalDocumentStatus;
  requiresConsent: boolean;
  createdBy: string | null;
  publishedBy: string | null;
  createdAt: Temporal.Instant;
  updatedAt: Temporal.Instant;
  publishedAt: Temporal.Instant | null;
}): LegalDocumentVersion {
  return {
    id: row.id,
    type: row.type,
    versionNumber: row.versionNumber,
    title: row.title,
    content: row.content,
    changeDescription: row.changeDescription,
    status: row.status,
    requiresConsent: row.requiresConsent,
    createdBy: row.createdBy,
    publishedBy: row.publishedBy,
    createdAt: row.createdAt.toString(),
    updatedAt: row.updatedAt.toString(),
    publishedAt: row.publishedAt ? row.publishedAt.toString() : null,
  };
}

async function recordLegalDenied(
  actorId: string,
  reason: string,
  meta?: RequestMeta,
  permissionKey?: string,
) {
  const { recordPrivilegedActionDenied } = await import('./audit-log');
  await recordPrivilegedActionDenied({
    actorId,
    action: 'LEGAL_DOCUMENT_CHANGE_DENIED',
    resourceType: 'legal_document',
    requestedAction: 'manage_legal_document',
    reason,
    ...(permissionKey ? { permissionKey } : {}),
    ipAddress: meta?.ipAddress ?? null,
    userAgent: meta?.userAgent ?? null,
  });
}

async function requireAdminActor(tx: Transaction, actorId: string, meta?: RequestMeta) {
  const auth = await import('./auth-service');
  const { getEffectivePermissionsWithOrm } = await import('./permission-resolver');
  const { hasPermissionKey } = await import('./permissions');
  const actor = await tx.orm.public.User.first({ id: actorId });
  if (!actor) throw new auth.NotFoundError('Benutzerkonto nicht gefunden.');
  if (actor.emailVerified === null) {
    await recordLegalDenied(actor.id, 'EMAIL_NOT_VERIFIED', meta);
    throw new auth.ForbiddenError(
      'Aktionen an rechtlichen Inhalten erfordern eine bestätigte E-Mail-Adresse.',
      'EMAIL_NOT_VERIFIED',
    );
  }
  if (!isAccountAccessible(actor.status, actor.suspendedUntil)) {
    await recordLegalDenied(actor.id, 'ACCOUNT_SUSPENDED', meta);
    throw new auth.ForbiddenError(
      'Ein gesperrtes Konto kann keine rechtlichen Inhalte verwalten.',
      'ACCOUNT_SUSPENDED',
    );
  }
  const effective = await getEffectivePermissionsWithOrm(tx.orm, {
    id: actor.id,
    role: actor.role as Role,
  });
  if (!hasPermissionKey(effective, 'system.legal.manage')) {
    await recordLegalDenied(actor.id, 'MISSING_PERMISSION', meta, 'system.legal.manage');
    throw new auth.ForbiddenError(
      'Für die Verwaltung rechtlicher Inhalte ist die Berechtigung „system.legal.manage“ erforderlich.',
      'MISSING_PERMISSION',
    );
  }
  return actor;
}

async function writeAudit(
  tx: Transaction,
  actorId: string,
  action: string,
  details: unknown,
  meta?: RequestMeta,
): Promise<void> {
  await tx.orm.public.AuditLog.create({
    userId: actorId,
    action,
    details: details ? JSON.stringify(details) : null,
    ipAddress: meta?.ipAddress ?? null,
    userAgent: meta?.userAgent ?? null,
  });
}

function maxVersion(rows: { versionNumber: number }[]): number {
  return rows.reduce((max, row) => Math.max(max, row.versionNumber), 0);
}

/**
 * Every publication replaces the previous published version, which stays stored
 * as ARCHIVED and can be restored as a new draft. Nothing is deleted.
 */
async function archivePublishedVersions(
  tx: Transaction,
  type: LegalDocumentType,
  keepId?: string,
): Promise<void> {
  const published = await tx.orm.public.LegalDocument.where({ type, status: 'PUBLISHED' }).all();
  for (const row of published as { id: string }[]) {
    if (row.id === keepId) continue;
    await tx.orm.public.LegalDocument.where({ id: row.id }).update({ status: 'ARCHIVED' });
  }
}

/** Placeholders and a foreign responsible party must never go live. */
async function assertPublishable(content: string): Promise<void> {
  const problems = findLegalContentProblems(content);
  if (problems.length === 0) return;
  const auth = await import('./auth-service');
  throw new auth.AuthError(
    `Veröffentlichung blockiert: ${problems.map((problem) => problem.message).join(' ')}`,
    400,
    'LEGAL_CONTENT_INVALID',
  );
}

export async function getPublishedLegalDocument(
  type: LegalDocumentType,
  locale: Locale = DEFAULT_LOCALE,
): Promise<LegalDocumentVersion | null> {
  try {
    const rows = await (await getDb()).orm.public.LegalDocument.where({ type, status: 'PUBLISHED' })
      .orderBy((doc) => doc.versionNumber.desc())
      .all();
    const row = rows[0];
    if (!row) return null;

    const version = toVersion(row as never);
    if (locale === DEFAULT_LOCALE) return version;

    // Legal texts are machine translations at best and are created with
    // `REVIEW_REQUIRED`; only an explicitly approved row replaces the German
    // text here. Status, consent flag and version number are never localized.
    const localized = (await localizeRecord(
      'LegalDocument',
      version.id,
      locale,
      version as unknown as Record<string, unknown>,
    )) as unknown as LegalDocumentVersion;
    if (localized.title !== version.title || localized.content !== version.content) {
      return { ...localized, translated: true };
    }
    return version;
  } catch (error) {
    logLegalReadFailure(type, error);
    throw new LegalDocumentUnavailableError();
  }
}

export async function listLegalDocumentVersions(
  type: LegalDocumentType,
): Promise<LegalDocumentVersion[]> {
  const rows = await (await getDb()).orm.public.LegalDocument.where({ type })
    .orderBy((doc) => doc.versionNumber.desc())
    .all();
  return rows.map((row) => toVersion(row as never));
}

export async function getLegalDocumentById(id: string): Promise<LegalDocumentVersion | null> {
  const row = await (await getDb()).orm.public.LegalDocument.first({ id });
  return row ? toVersion(row as never) : null;
}

export async function createLegalDocumentDraft(input: {
  actorId: string;
  type: LegalDocumentType;
  content: string;
  title?: string | null;
  changeDescription?: string | null;
  requiresConsent?: boolean;
  meta?: RequestMeta;
}): Promise<LegalDocumentVersion> {
  return (await getDb()).transaction(async (tx) => {
    await requireAdminActor(tx, input.actorId, input.meta);
    await lockLegalDocumentType(tx, input.type);
    const existing = await tx.orm.public.LegalDocument.where({ type: input.type }).all();
    const versionNumber = maxVersion(existing as { versionNumber: number }[]) + 1;
    const created = await tx.orm.public.LegalDocument.create({
      type: input.type,
      versionNumber,
      title: input.title ?? null,
      content: input.content,
      changeDescription: input.changeDescription ?? null,
      status: 'DRAFT',
      requiresConsent: input.requiresConsent ?? (input.type === 'NUTZUNGSBEDINGUNGEN' ? false : false),
      createdBy: input.actorId,
      publishedBy: null,
      publishedAt: null,
    });
    await writeAudit(tx, input.actorId, 'LEGAL_DOCUMENT_DRAFT_CREATED', {
      documentId: created.id,
      type: input.type,
      versionNumber,
    }, input.meta);
    return toVersion(created as never);
  });
}

export async function updateLegalDocumentDraft(input: {
  actorId: string;
  documentId: string;
  content: string;
  title?: string | null;
  changeDescription?: string | null;
  requiresConsent?: boolean;
  meta?: RequestMeta;
}): Promise<LegalDocumentVersion> {
  return (await getDb()).transaction(async (tx) => {
    await requireAdminActor(tx, input.actorId, input.meta);
    const preliminary = await tx.orm.public.LegalDocument.first({ id: input.documentId });
    if (!preliminary) throw new (await import('./auth-service')).NotFoundError('Dokumentversion nicht gefunden.');
    await lockLegalDocumentType(tx, (preliminary as { type: LegalDocumentType }).type);
    const existing = await tx.orm.public.LegalDocument.first({ id: input.documentId });
    if (!existing) throw new (await import('./auth-service')).NotFoundError('Dokumentversion nicht gefunden.');
    if ((existing as { status: string }).status !== 'DRAFT') {
      throw new (await import('./auth-service')).AuthError('Nur Entwürfe können bearbeitet werden.', 400, 'NOT_DRAFT');
    }
    await tx.orm.public.LegalDocument.where({ id: existing.id }).update({
      title: input.title === undefined ? (existing as { title: string | null }).title : input.title,
      content: input.content,
      changeDescription: input.changeDescription === undefined ? (existing as { changeDescription: string | null }).changeDescription : input.changeDescription,
      requiresConsent: input.requiresConsent === undefined ? (existing as { requiresConsent: boolean }).requiresConsent : input.requiresConsent,
    });
    const updated = await tx.orm.public.LegalDocument.first({ id: existing.id });
    if (!updated) throw new (await import('./auth-service')).NotFoundError('Dokumentversion nicht gefunden.');
    await writeAudit(tx, input.actorId, 'LEGAL_DOCUMENT_DRAFT_UPDATED', {
      documentId: existing.id,
      type: (existing as { type: LegalDocumentType }).type,
    }, input.meta);
    return toVersion(updated as never);
  });
}

export async function publishLegalDocument(input: {
  actorId: string;
  documentId?: string;
  type?: LegalDocumentType;
  content?: string;
  title?: string | null;
  changeDescription?: string | null;
  requiresConsent?: boolean;
  meta?: RequestMeta;
}): Promise<LegalDocumentVersion> {
  return (await getDb()).transaction(async (tx) => {
    await requireAdminActor(tx, input.actorId, input.meta);

    if (input.documentId) {
      const preliminary = await tx.orm.public.LegalDocument.first({ id: input.documentId });
      if (!preliminary) throw new (await import('./auth-service')).NotFoundError('Dokumentversion nicht gefunden.');
      await lockLegalDocumentType(tx, (preliminary as { type: LegalDocumentType }).type);
      // Re-read after acquiring the lock: a concurrent publication may have
      // changed this draft while this transaction was waiting.
      const existing = await tx.orm.public.LegalDocument.first({ id: input.documentId });
      if (!existing) throw new (await import('./auth-service')).NotFoundError('Dokumentversion nicht gefunden.');
      const e = existing as unknown as {
        id: string;
        type: LegalDocumentType;
        content: string;
        title: string | null;
        changeDescription: string | null;
        requiresConsent: boolean;
        status: LegalDocumentStatus;
      };

      if (e.status === 'PUBLISHED') {
        // A repeated request for the same draft is an idempotent no-op when it
        // asks for exactly the state that was already published. It creates
        // no new version, no archive change and no additional audit entry.
        const desired = {
          content: input.content === undefined ? e.content : input.content,
          title: input.title === undefined ? e.title : input.title,
          changeDescription:
            input.changeDescription === undefined ? e.changeDescription : input.changeDescription,
          requiresConsent:
            input.requiresConsent === undefined ? e.requiresConsent : input.requiresConsent,
        };
        if (
          desired.content === e.content &&
          desired.title === e.title &&
          desired.changeDescription === e.changeDescription &&
          desired.requiresConsent === e.requiresConsent
        ) {
          return toVersion(existing as never);
        }
        throw new (await import('./auth-service')).AuthError(
          'Diese Version ist bereits veröffentlicht. Für Änderungen ist ein neuer Entwurf erforderlich.',
          409,
          'LEGAL_DOCUMENT_ALREADY_PUBLISHED',
        );
      }

      if (e.status !== 'DRAFT') {
        throw new (await import('./auth-service')).AuthError(
          'Nur Entwürfe können veröffentlicht werden. Archivierte Versionen müssen zuerst wiederhergestellt werden.',
          409,
          'LEGAL_DOCUMENT_NOT_DRAFT',
        );
      }

      await assertPublishable(input.content ?? e.content);
      await archivePublishedVersions(tx, e.type, e.id);
      // Mark draft as published in place (counts as a publication/version).
      await tx.orm.public.LegalDocument.where({ id: e.id }).update({
        status: 'PUBLISHED',
        publishedAt: Temporal.Now.instant(),
        publishedBy: input.actorId,
        changeDescription:
          input.changeDescription === undefined ? e.changeDescription : input.changeDescription,
        requiresConsent:
          input.requiresConsent === undefined ? e.requiresConsent : input.requiresConsent,
        content: input.content === undefined ? e.content : input.content,
        title: input.title === undefined ? e.title : input.title,
      });
      const updated = await tx.orm.public.LegalDocument.first({ id: e.id });
      if (!updated) throw new (await import('./auth-service')).NotFoundError('Dokumentversion nicht gefunden.');
      const u = updated as unknown as { type: LegalDocumentType; requiresConsent: boolean };
      await writeAudit(tx, input.actorId, 'LEGAL_DOCUMENT_PUBLISHED', {
        documentId: e.id,
        type: e.type,
        versionNumber: (updated as { versionNumber: number }).versionNumber,
        requiresConsent: u.requiresConsent,
      }, input.meta);
      return toVersion(updated as never);
    }

    // Create a new published version from the provided content.
    const type = input.type;
    if (!type) throw new (await import('./auth-service')).AuthError('Dokumenttyp fehlt.', 400, 'VALIDATION_ERROR');
    await lockLegalDocumentType(tx, type);
    const content = input.content ?? '';
    await assertPublishable(content);

    // Same idempotency guarantee when no draft id is supplied: an identical
    // repeat of the current published content does not create a new version.
    // Any real difference still publishes a new version below.
    const desired = {
      title: input.title ?? null,
      content,
      changeDescription: input.changeDescription ?? null,
      requiresConsent: input.requiresConsent ?? false,
    };
    const publishedRows = await tx.orm.public.LegalDocument.where({ type, status: 'PUBLISHED' }).all();
    const current = (publishedRows[0] ?? null) as unknown as {
      id: string;
      title: string | null;
      content: string;
      changeDescription: string | null;
      requiresConsent: boolean;
    } | null;
    if (
      current &&
      current.title === desired.title &&
      current.content === desired.content &&
      current.changeDescription === desired.changeDescription &&
      current.requiresConsent === desired.requiresConsent
    ) {
      return toVersion(current as never);
    }

    await archivePublishedVersions(tx, type);
    const all = await tx.orm.public.LegalDocument.where({ type }).all();
    const versionNumber = maxVersion(all as { versionNumber: number }[]) + 1;
    const created = await tx.orm.public.LegalDocument.create({
      type,
      versionNumber,
      title: desired.title,
      content: desired.content,
      changeDescription: desired.changeDescription,
      status: 'PUBLISHED',
      requiresConsent: desired.requiresConsent,
      createdBy: input.actorId,
      publishedBy: input.actorId,
      publishedAt: Temporal.Now.instant(),
    });
    await writeAudit(tx, input.actorId, 'LEGAL_DOCUMENT_PUBLISHED', {
      documentId: created.id,
      type,
      versionNumber,
    }, input.meta);
    return toVersion(created as never);
  });
}

export async function restoreLegalDocumentVersion(input: {
  actorId: string;
  versionId: string;
  meta?: RequestMeta;
}): Promise<LegalDocumentVersion> {
  return (await getDb()).transaction(async (tx) => {
    await requireAdminActor(tx, input.actorId, input.meta);
    const preliminary = await tx.orm.public.LegalDocument.first({ id: input.versionId });
    if (!preliminary) throw new (await import('./auth-service')).NotFoundError('Dokumentversion nicht gefunden.');
    await lockLegalDocumentType(tx, (preliminary as { type: LegalDocumentType }).type);
    const existing = await tx.orm.public.LegalDocument.first({ id: input.versionId });
    if (!existing) throw new (await import('./auth-service')).NotFoundError('Dokumentversion nicht gefunden.');
    const e = existing as unknown as { type: LegalDocumentType; content: string; title: string | null; changeDescription: string | null; requiresConsent: boolean };
    const all = await tx.orm.public.LegalDocument.where({ type: e.type }).all();
    const versionNumber = maxVersion(all as { versionNumber: number }[]) + 1;
    const created = await tx.orm.public.LegalDocument.create({
      type: e.type,
      versionNumber,
      title: e.title,
      content: e.content,
      changeDescription: `Wiederhergestellt aus Version ${ (existing as { versionNumber: number }).versionNumber }`,
      status: 'DRAFT',
      requiresConsent: e.requiresConsent,
      createdBy: input.actorId,
      publishedBy: null,
      publishedAt: null,
    });
    await writeAudit(tx, input.actorId, 'LEGAL_DOCUMENT_VERSION_RESTORED', {
      sourceVersionId: input.versionId,
      newDocumentId: created.id,
      type: e.type,
    }, input.meta);
    return toVersion(created as never);
  });
}

// Consent handling
export async function recordLegalConsent(input: {
  userId: string;
  documentType: LegalDocumentType;
  documentVersionId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}): Promise<void> {
  await (await getDb()).orm.public.LegalConsent.create({
    userId: input.userId,
    documentType: input.documentType,
    documentVersionId: input.documentVersionId,
    ipAddress: input.ipAddress ?? null,
    userAgent: input.userAgent ?? null,
  });
  try {
    await (await getDb()).orm.public.AuditLog.create({
      userId: input.userId,
      action: 'LEGAL_CONSENT_RECORDED',
      details: JSON.stringify({
        documentType: input.documentType,
        documentVersionId: input.documentVersionId,
      }),
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
    });
  } catch {
    // non-critical
  }
}

export async function getLatestLegalConsent(userId: string, type: LegalDocumentType) {
  const rows = await (await getDb()).orm.public.LegalConsent.where({ userId, documentType: type })
    .orderBy((c) => c.acceptedAt.desc())
    .all();
  return rows[0] ?? null;
}

/**
 * Published versions that explicitly require consent and have not been accepted
 * by this user yet. Used for the notice shown to existing users after login.
 */
export async function listOutstandingLegalConsents(
  userId: string,
): Promise<LegalDocumentVersion[]> {
  const types: LegalDocumentType[] = ['NUTZUNGSBEDINGUNGEN', 'DATENSCHUTZ'];
  const outstanding: LegalDocumentVersion[] = [];

  for (const type of types) {
    const published = await getPublishedLegalDocument(type);
    if (!published || !published.requiresConsent) continue;
    const consent = await getLatestLegalConsent(userId, type);
    const acceptedId = (consent as { documentVersionId: string } | null)?.documentVersionId;
    if (acceptedId !== published.id) {
      outstanding.push(published);
    }
  }

  return outstanding;
}

export async function hasAcceptedLatestTerms(userId: string): Promise<boolean> {
  const published = await getPublishedLegalDocument('NUTZUNGSBEDINGUNGEN');
  if (!published) return true;
  const consent = await getLatestLegalConsent(userId, 'NUTZUNGSBEDINGUNGEN');
  if (!consent) return false;
  return (consent as { documentVersionId: string }).documentVersionId === published.id;
}

// Privacy impact marking
export async function markPrivacyRelevantChange(input: {
  actorId: string;
  area: string;
  description: string;
  meta?: RequestMeta;
}): Promise<void> {
  await (await getDb()).transaction(async (tx) => {
    await requireAdminActor(tx, input.actorId, input.meta);
    await tx.orm.public.PrivacyImpactNote.create({
      area: input.area,
      description: input.description,
      markedById: input.actorId,
    });
    await writeAudit(tx, input.actorId, 'PRIVACY_RELEVANT_CHANGE_MARKED', {
      area: input.area,
      description: input.description,
    }, input.meta);
  });
}

export async function listPrivacyImpactNotes() {
  return (await getDb()).orm.public.PrivacyImpactNote.orderBy((n) => n.createdAt.desc()).all();
}

// Aliases for compatibility
export const getPublishedDocument = getPublishedLegalDocument;
export const listVersions = listLegalDocumentVersions;
export const saveDraft = createLegalDocumentDraft;
export const updateDraft = updateLegalDocumentDraft;
export const publish = publishLegalDocument;
export const restoreVersion = restoreLegalDocumentVersion;
export const recordConsent = recordLegalConsent;
export const markPrivacyImpact = markPrivacyRelevantChange;