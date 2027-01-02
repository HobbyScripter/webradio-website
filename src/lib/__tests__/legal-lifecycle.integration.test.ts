/**
 * @jest-environment node
 *
 * Real PostgreSQL test for the legal-document lifecycle:
 * publication archives the previous version, invalid content never goes live,
 * archived versions stay restorable and consent is bound to a version.
 *
 * Runs against the disposable `_test` database created by
 * `npm run test:integration`; nothing is mocked.
 */
import { registerUser, ensureTestDatabase } from '../auth-service';
import { db } from '../db';
import {
  LEGAL_DOCUMENT_LOCK_NAMESPACE,
  createLegalDocumentDraft,
  getLatestLegalConsent,
  getPublishedLegalDocument,
  listLegalDocumentVersions,
  listOutstandingLegalConsents,
  publishLegalDocument,
  recordLegalConsent,
  restoreLegalDocumentVersion,
  updateLegalDocumentDraft,
} from '../legal-document-service';
import { REPORT_LOCK_NAMESPACE } from '../report-service';

const RUN = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
const TYPE = 'NUTZUNGSBEDINGUNGEN' as const;
const PASSWORD = 'LegalLifecycle2026!';

let adminId = '';
let memberId = '';
let firstVersionId = '';
let secondVersionId = '';
let thirdVersionId = '';

type PreExisting = { id: string; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' };
let preExisting: PreExisting[] = [];

const VALID_CONTENT = [
  '## Nutzungsbedingungen',
  '',
  'Betreiber: Testwert name, Teststraße 1, 12345 Teststadt.',
  '',
  'Es gelten die folgenden Regeln für die Nutzung des Angebots.',
].join('\n');

const SECOND_CONTENT = `${VALID_CONTENT}\n\n## Änderung\n\nNeue Fassung mit ergänzten Pflichten.`;

const THIRD_CONTENT = `${SECOND_CONTENT}\n\n## Weitere Änderung\n\nDritte Fassung zur Zustimmungsprüfung.`;

beforeAll(async () => {
  ensureTestDatabase();

  const admin = await registerUser({
    acceptedTerms: true,
    acceptedPrivacy: true,
    email: `legal_admin_${RUN}@webradio.test`,
    password: PASSWORD,
    confirmPassword: PASSWORD,
    name: 'Legal Admin',
  });
  adminId = admin.id;
  // Fixture setup only: this suite needs an administrator to act as publisher.
  await db.orm.public.User.where({ id: adminId }).update({
    role: 'ADMIN',
    emailVerified: Temporal.Now.instant(),
  });

  const member = await registerUser({
    acceptedTerms: true,
    acceptedPrivacy: true,
    email: `legal_member_${RUN}@webradio.test`,
    password: PASSWORD,
    confirmPassword: PASSWORD,
    name: 'Legal Member',
  });
  memberId = member.id;

  // Remember any pre-existing versions of this type so the suite can restore
  // the database to the state it found, instead of leaving test archives behind.
  const existing = await listLegalDocumentVersions(TYPE);
  preExisting = existing.map((version) => ({ id: version.id, status: version.status }));

  await db.orm.public.LegalConsent.where({ userId: memberId }).deleteAll();
});

afterAll(async () => {
  await db.orm.public.LegalConsent.where({ userId: memberId }).deleteAll();
  await db.orm.public.LegalDocument.where({ createdBy: adminId }).deleteAll();
  await db.orm.public.AuditLog.where({ userId: adminId }).deleteAll();
  await db.orm.public.AuditLog.where({ userId: memberId }).deleteAll();
  await db.orm.public.User.where({ id: adminId }).deleteAll();
  await db.orm.public.User.where({ id: memberId }).deleteAll();

  for (const version of preExisting) {
    await db.orm.public.LegalDocument.where({ id: version.id }).update({
      status: version.status,
    });
  }

  await db.close();
});

describe('Legal document publication', () => {
  it('publishes a draft in place and keeps it as the current version', async () => {
    const draft = await createLegalDocumentDraft({
      actorId: adminId,
      type: TYPE,
      content: VALID_CONTENT,
      title: 'Nutzungsbedingungen',
      changeDescription: 'Erste Fassung',
    });
    expect(draft.status).toBe('DRAFT');
    firstVersionId = draft.id;

    const published = await publishLegalDocument({
      actorId: adminId,
      documentId: draft.id,
    });

    expect(published.id).toBe(draft.id);
    expect(published.status).toBe('PUBLISHED');
    expect(published.publishedAt).not.toBeNull();
    expect(published.publishedBy).toBe(adminId);

    const current = await getPublishedLegalDocument(TYPE);
    expect(current?.id).toBe(draft.id);
    expect(current?.content).toContain('Testwert name');
  });

  it('archives the previous published version instead of deleting it', async () => {
    const draft = await createLegalDocumentDraft({
      actorId: adminId,
      type: TYPE,
      content: SECOND_CONTENT,
      requiresConsent: true,
    });
    secondVersionId = draft.id;

    const published = await publishLegalDocument({
      actorId: adminId,
      documentId: draft.id,
    });
    expect(published.status).toBe('PUBLISHED');
    expect(published.requiresConsent).toBe(true);

    const archived = await db.orm.public.LegalDocument.first({ id: firstVersionId });
    expect(archived).not.toBeNull();
    expect(archived?.status).toBe('ARCHIVED');
    expect(archived?.content).toBe(VALID_CONTENT);
    expect(archived?.publishedAt).not.toBeNull();

    const versions = await listLegalDocumentVersions(TYPE);
    const ids = versions.map((version) => version.id);
    expect(ids).toContain(firstVersionId);
    expect(ids).toContain(secondVersionId);

    const current = await getPublishedLegalDocument(TYPE);
    expect(current?.id).toBe(secondVersionId);
  });

  it('refuses to publish placeholders or a foreign responsible party', async () => {
    const placeholderDraft = await createLegalDocumentDraft({
      actorId: adminId,
      type: TYPE,
      content: `${VALID_CONTENT}\n\nAnbieter: [Name des Anbieters]`,
    });

    await expect(
      publishLegalDocument({ actorId: adminId, documentId: placeholderDraft.id }),
    ).rejects.toMatchObject({ code: 'LEGAL_CONTENT_INVALID' });

    await expect(
      publishLegalDocument({
        actorId: adminId,
        type: TYPE,
        content: 'Verantwortlicher: vercel.com',
      }),
    ).rejects.toMatchObject({ code: 'LEGAL_CONTENT_INVALID' });

    const stillDraft = await db.orm.public.LegalDocument.first({ id: placeholderDraft.id });
    expect(stillDraft?.status).toBe('DRAFT');

    // Nothing was published or archived by the refused attempts.
    const current = await getPublishedLegalDocument(TYPE);
    expect(current?.id).toBe(secondVersionId);
    const archived = await db.orm.public.LegalDocument.first({ id: firstVersionId });
    expect(archived?.status).toBe('ARCHIVED');
  });

  it('publishes a new version without a draft and archives the old one atomically', async () => {
    const published = await publishLegalDocument({
      actorId: adminId,
      type: TYPE,
      content: THIRD_CONTENT,
      requiresConsent: true,
      changeDescription: 'Dritte Fassung',
    });
    thirdVersionId = published.id;

    expect(published.status).toBe('PUBLISHED');
    expect(published.versionNumber).toBeGreaterThan(2);

    const previous = await db.orm.public.LegalDocument.first({ id: secondVersionId });
    expect(previous?.status).toBe('ARCHIVED');

    const current = await getPublishedLegalDocument(TYPE);
    expect(current?.id).toBe(thirdVersionId);

    const publishedRows = await db.orm.public.LegalDocument.where({
      type: TYPE,
      status: 'PUBLISHED',
    }).all();
    const ownRows = publishedRows.filter((row) => row.createdBy === adminId);
    expect(ownRows).toHaveLength(1);
  });

  it('restores an archived version as a new draft without changing the published one', async () => {
    const restored = await restoreLegalDocumentVersion({
      actorId: adminId,
      versionId: firstVersionId,
    });

    expect(restored.status).toBe('DRAFT');
    expect(restored.content).toBe(VALID_CONTENT);
    expect(restored.versionNumber).toBeGreaterThan(3);

    const archived = await db.orm.public.LegalDocument.first({ id: firstVersionId });
    expect(archived?.status).toBe('ARCHIVED');

    const current = await getPublishedLegalDocument(TYPE);
    expect(current?.id).toBe(thirdVersionId);
  });
});

describe('Consent on a published version', () => {
  it('counts a version that requires consent as outstanding until accepted', async () => {
    const outstandingBefore = (await listOutstandingLegalConsents(memberId)).filter(
      (document) => document.type === TYPE,
    );
    expect(outstandingBefore.map((document) => document.id)).toContain(thirdVersionId);

    await recordLegalConsent({
      userId: memberId,
      documentType: TYPE,
      documentVersionId: thirdVersionId,
      ipAddress: '127.0.0.1',
      userAgent: 'jest',
    });

    const consent = await getLatestLegalConsent(memberId, TYPE);
    expect(consent?.documentVersionId).toBe(thirdVersionId);
    expect(consent?.acceptedAt).toBeTruthy();

    const outstandingAfter = (await listOutstandingLegalConsents(memberId)).filter(
      (document) => document.type === TYPE,
    );
    expect(outstandingAfter.map((document) => document.id)).not.toContain(thirdVersionId);
  });

  it('keeps earlier consents and asks again after the next publication', async () => {
    const nextContent = `${THIRD_CONTENT}\n\n## Vierte Fassung\n\nErneute Zustimmung nötig.`;
    const next = await publishLegalDocument({
      actorId: adminId,
      type: TYPE,
      content: nextContent,
      requiresConsent: true,
    });

    const outstanding = (await listOutstandingLegalConsents(memberId)).filter(
      (document) => document.type === TYPE,
    );
    expect(outstanding.map((document) => document.id)).toEqual([next.id]);

    const consents = await db.orm.public.LegalConsent.where({
      userId: memberId,
      documentType: TYPE,
    }).all();
    expect(consents).toHaveLength(1);
    expect(consents[0]?.documentVersionId).toBe(thirdVersionId);

    // The previous published version is archived, the consent itself untouched.
    const previous = await db.orm.public.LegalDocument.first({ id: thirdVersionId });
    expect(previous?.status).toBe('ARCHIVED');

    await recordLegalConsent({
      userId: memberId,
      documentType: TYPE,
      documentVersionId: next.id,
    });

    const after = (await listOutstandingLegalConsents(memberId)).filter(
      (document) => document.type === TYPE,
    );
    expect(after).toEqual([]);

    const history = await db.orm.public.LegalConsent.where({
      userId: memberId,
      documentType: TYPE,
    }).all();
    expect(history).toHaveLength(2);
    expect(history.map((row) => row.documentVersionId)).toEqual(
      expect.arrayContaining([thirdVersionId, next.id]),
    );
  });
});

describe('Concurrent publication', () => {
  function fulfilled<T>(results: PromiseSettledResult<T>[]): T[] {
    return results
      .filter((result): result is PromiseFulfilledResult<T> => result.status === 'fulfilled')
      .map((result) => result.value);
  }

  it('serializes parallel publications with distinct content so version numbers stay unique and only one version is published', async () => {
    const results = await Promise.allSettled([
      publishLegalDocument({
        actorId: adminId,
        type: TYPE,
        content: `${VALID_CONTENT}\n\n## Parallele Fassung A\n\nInhalt A.`,
        changeDescription: 'Parallel A',
      }),
      publishLegalDocument({
        actorId: adminId,
        type: TYPE,
        content: `${VALID_CONTENT}\n\n## Parallele Fassung B\n\nInhalt B.`,
        changeDescription: 'Parallel B',
      }),
    ]);

    const publishedCalls = fulfilled(results);
    expect(publishedCalls).toHaveLength(2);
    expect(publishedCalls[0]!.versionNumber).not.toBe(publishedCalls[1]!.versionNumber);
    expect(publishedCalls[0]!.id).not.toBe(publishedCalls[1]!.id);

    const ownRows = (await listLegalDocumentVersions(TYPE)).filter(
      (version) => version.createdBy === adminId,
    );
    const numbers = ownRows.map((version) => version.versionNumber);
    expect(new Set(numbers).size).toBe(numbers.length);

    const current = await getPublishedLegalDocument(TYPE);
    expect(current).not.toBeNull();
    expect([publishedCalls[0]!.id, publishedCalls[1]!.id]).toContain(current!.id);

    const publishedRows = (await db.orm.public.LegalDocument.where({
      type: TYPE,
      status: 'PUBLISHED',
    }).all()).filter((row) => row.createdBy === adminId);
    expect(publishedRows).toHaveLength(1);

    const archivedIds = [publishedCalls[0]!.id, publishedCalls[1]!.id].filter(
      (id) => id !== current!.id,
    );
    const archived = await db.orm.public.LegalDocument.first({ id: archivedIds[0] });
    expect(archived?.status).toBe('ARCHIVED');
  });

  it('treats parallel publication of the same draft as one publication without duplicate versions', async () => {
    const draft = await createLegalDocumentDraft({
      actorId: adminId,
      type: TYPE,
      content: `${VALID_CONTENT}\n\n## Doppelte Veröffentlichung\n\nInhalt.`,
      changeDescription: 'Doppelklick',
    });

    const results = await Promise.allSettled([
      publishLegalDocument({ actorId: adminId, documentId: draft.id }),
      publishLegalDocument({ actorId: adminId, documentId: draft.id }),
    ]);

    const publishedCalls = fulfilled(results);
    expect(publishedCalls).toHaveLength(2);
    expect(publishedCalls[0]!.id).toBe(draft.id);
    expect(publishedCalls[1]!.id).toBe(draft.id);
    expect(publishedCalls[0]!.versionNumber).toBe(publishedCalls[1]!.versionNumber);
    expect(publishedCalls[0]!.status).toBe('PUBLISHED');

    const rows = await listLegalDocumentVersions(TYPE);
    const numbers = rows.map((version) => version.versionNumber);
    expect(new Set(numbers).size).toBe(numbers.length);

    const audits = await db.orm.public.AuditLog.where({
      userId: adminId,
      action: 'LEGAL_DOCUMENT_PUBLISHED',
    }).all();
    expect(audits.filter((entry) => (entry.details ?? '').includes(draft.id))).toHaveLength(1);

    const current = await getPublishedLegalDocument(TYPE);
    expect(current?.id).toBe(draft.id);
    const publishedRows = (await db.orm.public.LegalDocument.where({
      type: TYPE,
      status: 'PUBLISHED',
    }).all()).filter((row) => row.createdBy === adminId);
    expect(publishedRows).toHaveLength(1);
  });
});

describe('Idempotent publication of a draft (B-02)', () => {
  async function auditCount(documentId: string): Promise<number> {
    const rows = await db.orm.public.AuditLog.where({
      userId: adminId,
      action: 'LEGAL_DOCUMENT_PUBLISHED',
    }).all();
    return rows.filter((entry) => (entry.details ?? '').includes(documentId)).length;
  }

  it('treats an identical second publish call as a no-op (same version, no extra audit)', async () => {
    const content = `${VALID_CONTENT}\n\n## Idempotent\n\nNur einmal veröffentlichen.`;
    const draft = await createLegalDocumentDraft({
      actorId: adminId,
      type: TYPE,
      content,
      title: 'Idempotent',
      changeDescription: 'Einmalige Fassung',
      requiresConsent: false,
    });
    const first = await publishLegalDocument({
      actorId: adminId,
      documentId: draft.id,
      content,
      title: 'Idempotent',
      changeDescription: 'Einmalige Fassung',
      requiresConsent: false,
    });
    expect(first.id).toBe(draft.id);
    expect(first.status).toBe('PUBLISHED');
    expect(await auditCount(draft.id)).toBe(1);
    const versionsBefore = await listLegalDocumentVersions(TYPE);

    const second = await publishLegalDocument({
      actorId: adminId,
      documentId: draft.id,
      content,
      title: 'Idempotent',
      changeDescription: 'Einmalige Fassung',
      requiresConsent: false,
    });
    expect(second).toMatchObject({
      id: first.id,
      versionNumber: first.versionNumber,
      status: 'PUBLISHED',
      publishedAt: first.publishedAt,
    });

    const third = await publishLegalDocument({ actorId: adminId, documentId: draft.id });
    expect(third).toMatchObject({ id: first.id, versionNumber: first.versionNumber });

    const versionsAfter = await listLegalDocumentVersions(TYPE);
    expect(versionsAfter).toHaveLength(versionsBefore.length);
    expect(await auditCount(draft.id)).toBe(1);
    const row = await db.orm.public.LegalDocument.first({ id: draft.id });
    expect(row?.status).toBe('PUBLISHED');
    expect(row?.content).toBe(content);
  });

  it('rejects a changed payload for an already published draft without creating a version', async () => {
    const content = `${VALID_CONTENT}\n\n## Unveränderlich\n\nVeröffentlichte Fassung.`;
    const draft = await createLegalDocumentDraft({
      actorId: adminId,
      type: TYPE,
      content,
      changeDescription: 'Unveränderlich',
    });
    const first = await publishLegalDocument({ actorId: adminId, documentId: draft.id });
    const versionsBefore = await listLegalDocumentVersions(TYPE);

    await expect(
      publishLegalDocument({
        actorId: adminId,
        documentId: draft.id,
        content: `${content}\n\n## Nachträglich geändert\n\nDarf keine Zusatzversion erzeugen.`,
      }),
    ).rejects.toMatchObject({ code: 'LEGAL_DOCUMENT_ALREADY_PUBLISHED', statusCode: 409 });

    expect(await listLegalDocumentVersions(TYPE)).toHaveLength(versionsBefore.length);
    expect(await auditCount(draft.id)).toBe(1);
    const row = await db.orm.public.LegalDocument.first({ id: draft.id });
    expect(row?.status).toBe('PUBLISHED');
    expect(row?.content).toBe(content);
    expect(row?.versionNumber).toBe(first.versionNumber);
  });

  it('still publishes a real change after updating a draft and archives the previous version', async () => {
    const content = `${VALID_CONTENT}\n\n## Änderungsfassung\n\nErste Fassung.`;
    const draft = await createLegalDocumentDraft({ actorId: adminId, type: TYPE, content });
    const first = await publishLegalDocument({ actorId: adminId, documentId: draft.id });
    expect(first.status).toBe('PUBLISHED');

    const newDraft = await createLegalDocumentDraft({
      actorId: adminId,
      type: TYPE,
      content: `${VALID_CONTENT}\n\n## Änderungsfassung\n\nZweite Fassung.`,
      changeDescription: 'Echte Änderung',
    });
    const updated = await updateLegalDocumentDraft({
      actorId: adminId,
      documentId: newDraft.id,
      content: `${VALID_CONTENT}\n\n## Änderungsfassung\n\nZweite, geprüfte Fassung.`,
      changeDescription: 'Echte Änderung',
    });
    expect(updated.content).toContain('Zweite, geprüfte Fassung.');

    const second = await publishLegalDocument({ actorId: adminId, documentId: newDraft.id });
    expect(second.id).toBe(newDraft.id);
    expect(second.status).toBe('PUBLISHED');
    expect(second.versionNumber).toBeGreaterThan(first.versionNumber);
    expect(second.content).toContain('Zweite, geprüfte Fassung.');

    const previous = await db.orm.public.LegalDocument.first({ id: first.id });
    expect(previous?.status).toBe('ARCHIVED');
    const current = await getPublishedLegalDocument(TYPE);
    expect(current?.id).toBe(second.id);
    const publishedRows = (await db.orm.public.LegalDocument.where({ type: TYPE, status: 'PUBLISHED' }).all())
      .filter((row) => row.createdBy === adminId);
    expect(publishedRows).toHaveLength(1);
  });

  it('publishes a restored version and archives the previously published one', async () => {
    const content = `${VALID_CONTENT}\n\n## Wiederherstellung\n\nAusgangsfassung.`;
    const draft = await createLegalDocumentDraft({ actorId: adminId, type: TYPE, content });
    const first = await publishLegalDocument({ actorId: adminId, documentId: draft.id });

    const restored = await restoreLegalDocumentVersion({ actorId: adminId, versionId: first.id });
    expect(restored.status).toBe('DRAFT');
    expect(restored.id).not.toBe(first.id);
    expect(restored.versionNumber).toBeGreaterThan(first.versionNumber);

    const publishedRestore = await publishLegalDocument({ actorId: adminId, documentId: restored.id });
    expect(publishedRestore.id).toBe(restored.id);
    expect(publishedRestore.status).toBe('PUBLISHED');
    expect(publishedRestore.content).toBe(content);

    const previous = await db.orm.public.LegalDocument.first({ id: first.id });
    expect(previous?.status).toBe('ARCHIVED');
    expect(previous?.content).toBe(content);
    const current = await getPublishedLegalDocument(TYPE);
    expect(current?.id).toBe(restored.id);
  });

  it('applies the same idempotency guarantee when publishing by type without a document id', async () => {
    const content = `${VALID_CONTENT}\n\n## Typ-Pfad\n\nNur einmal je Inhalt.`;
    const payload: Parameters<typeof publishLegalDocument>[0] = {
      actorId: adminId,
      type: TYPE,
      content,
      title: 'Typ-Pfad',
      changeDescription: 'Typ-Pfad',
      requiresConsent: false,
    };
    const first = await publishLegalDocument(payload);
    expect(first.status).toBe('PUBLISHED');
    const versionsBefore = await listLegalDocumentVersions(TYPE);
    expect(await auditCount(first.id)).toBe(1);

    const repeated = await publishLegalDocument(payload);
    expect(repeated).toMatchObject({
      id: first.id,
      versionNumber: first.versionNumber,
      status: 'PUBLISHED',
      publishedAt: first.publishedAt,
    });
    expect(await listLegalDocumentVersions(TYPE)).toHaveLength(versionsBefore.length);
    expect(await auditCount(first.id)).toBe(1);

    const changed = await publishLegalDocument({ ...payload, content: `${content}\n\nNachtrag.` });
    expect(changed.id).not.toBe(first.id);
    expect(changed.versionNumber).toBeGreaterThan(first.versionNumber);
    const previous = await db.orm.public.LegalDocument.first({ id: first.id });
    expect(previous?.status).toBe('ARCHIVED');
    const current = await getPublishedLegalDocument(TYPE);
    expect(current?.id).toBe(changed.id);
  });
});

describe('Advisory lock namespaces (B-10)', () => {
  it('uses two distinct 32-bit lock namespaces for legal documents and reports', () => {
    expect(Number.isInteger(LEGAL_DOCUMENT_LOCK_NAMESPACE)).toBe(true);
    expect(Number.isInteger(REPORT_LOCK_NAMESPACE)).toBe(true);
    for (const namespace of [LEGAL_DOCUMENT_LOCK_NAMESPACE, REPORT_LOCK_NAMESPACE]) {
      expect(namespace).toBeGreaterThanOrEqual(-2147483648);
      expect(namespace).toBeLessThanOrEqual(2147483647);
    }
    expect(LEGAL_DOCUMENT_LOCK_NAMESPACE).not.toBe(REPORT_LOCK_NAMESPACE);
  });

  it('serializes each lock range without blocking the other namespace', async () => {
    const probe = `p2c-lock-probe-${Date.now()}`;
    const tryLock = async (namespace: number): Promise<boolean> => {
      return db.transaction(async (tx) => {
        const plan = tx.raw
          .sql`SELECT pg_try_advisory_xact_lock(${namespace}, hashtext(${probe})) AS ok`
          .returnsRow({ ok: 'pg/bool@1' })
          .build();
        const rows = (await tx.query(plan)) as { ok: boolean }[];
        return rows[0]?.ok ?? false;
      });
    };
    const hold = async (namespace: number, check: () => Promise<void>): Promise<void> => {
      let markLocked!: () => void;
      let release!: () => void;
      const locked = new Promise<void>((resolve) => { markLocked = resolve; });
      const gate = new Promise<void>((resolve) => { release = resolve; });
      const holder = db.transaction(async (tx) => {
        await tx.execute(
          tx.raw.sql`SELECT pg_advisory_xact_lock(${namespace}, hashtext(${probe}))`
            .affectedCount()
            .build(),
        );
        markLocked();
        await gate;
      });
      await locked;
      try {
        await check();
      } finally {
        release();
        await holder;
      }
    };

    await hold(LEGAL_DOCUMENT_LOCK_NAMESPACE, async () => {
      expect(await tryLock(LEGAL_DOCUMENT_LOCK_NAMESPACE)).toBe(false);
      expect(await tryLock(REPORT_LOCK_NAMESPACE)).toBe(true);
    });
    await hold(REPORT_LOCK_NAMESPACE, async () => {
      expect(await tryLock(REPORT_LOCK_NAMESPACE)).toBe(false);
      expect(await tryLock(LEGAL_DOCUMENT_LOCK_NAMESPACE)).toBe(true);
    });
  });
});
