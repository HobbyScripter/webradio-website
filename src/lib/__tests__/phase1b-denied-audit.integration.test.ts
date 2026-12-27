/**
 * @jest-environment node
 *
 * Real PostgreSQL checks that denied privileged actions in report, developer
 * application, catalogue moderation and legal services are audited even when
 * the service is called directly without the HTTP route guard.
 */
import { db } from '../db';
import { ensureTestDatabase } from '../auth-service';
import { dismissReport } from '../report-service';
import { decideDeveloperApplication } from '../developer-application-service';
import { removeCatalogEntry } from '../catalog-moderation-service';
import { decideCatalogEntry } from '../developer-catalog-service';
import { createLegalDocumentDraft } from '../legal-document-service';

const RUN = `deniedaudit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
let actorId = '';

beforeAll(async () => {
  ensureTestDatabase();
  const user = await db.orm.public.User.create({
    email: `denied_${RUN}@webradio.test`,
    passwordHash: 'not-used',
    role: 'USER',
    emailVerified: Temporal.Now.instant(),
    name: 'Denied Audit Actor',
    status: 'ACTIVE',
  });
  actorId = user.id;
});

afterAll(async () => {
  await db.orm.public.AuditLog.where({ userId: actorId }).deleteAll();
  await db.orm.public.User.where({ id: actorId }).delete();
  await db.close();
});

async function auditDetails(action: string) {
  const logs = await db.orm.public.AuditLog.where({ userId: actorId, action }).all();
  expect(logs).toHaveLength(1);
  return JSON.parse(logs[0]!.details ?? '{}') as Record<string, unknown>;
}

describe('denied privileged service actions write audit rows', () => {
  it('audits a denied report decision', async () => {
    await expect(
      dismissReport({ actorId, reportId: `report-${RUN}`, notes: 'Kein ausreichender Grund.' }),
    ).rejects.toMatchObject({ code: 'MISSING_PERMISSION' });
    expect(await auditDetails('REPORT_DECISION_DENIED')).toMatchObject({
      resourceType: 'content_report',
      requestedAction: 'decide_report',
      result: 'denied',
      reason: 'MISSING_PERMISSION',
      permissionKey: 'reports.manage',
      targetId: `report-${RUN}`,
    });
  });

  it('audits a denied developer application decision', async () => {
    await expect(
      decideDeveloperApplication({
        actorId,
        applicationId: `application-${RUN}`,
        decision: 'REJECTED',
        notes: 'Ablehnung ohne Berechtigung.',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await auditDetails('DEVELOPER_APPLICATION_DECISION_DENIED')).toMatchObject({
      resourceType: 'developer_application',
      requestedAction: 'decide_developer_application',
      result: 'denied',
      targetId: `application-${RUN}`,
    });
  });

  it('audits a denied standalone catalogue takedown', async () => {
    await expect(
      removeCatalogEntry({ actorId, kind: 'PLUGIN', entryId: `entry-${RUN}`, notes: 'Entfernen ohne Recht.' }),
    ).rejects.toMatchObject({ code: 'MISSING_PERMISSION' });
    expect(await auditDetails('CATALOG_TAKEDOWN_DENIED')).toMatchObject({
      resourceType: 'catalog_entry',
      requestedAction: 'remove_catalog_entry',
      result: 'denied',
      reason: 'MISSING_PERMISSION',
      permissionKey: 'moderation.decide',
      targetId: `entry-${RUN}`,
    });
  });

  it('audits a denied catalogue moderation decision', async () => {
    await expect(
      decideCatalogEntry({ actorId, kind: 'PLUGIN', entryId: `entry-${RUN}`, decision: 'APPROVED' }),
    ).rejects.toMatchObject({ code: 'MISSING_PERMISSION' });
    expect(await auditDetails('CATALOG_DECISION_DENIED')).toMatchObject({
      resourceType: 'catalog_entry',
      requestedAction: 'decide_catalog_entry',
      result: 'denied',
      reason: 'MISSING_PERMISSION',
      targetId: `entry-${RUN}`,
    });
  });

  it('audits a denied legal document change', async () => {
    await expect(
      createLegalDocumentDraft({
        actorId,
        type: 'IMPRESSUM',
        content: 'Inhalt ohne Berechtigung.',
        meta: { ipAddress: '198.51.100.9', userAgent: 'jest' },
      }),
    ).rejects.toMatchObject({ code: 'MISSING_PERMISSION' });
    expect(await auditDetails('LEGAL_DOCUMENT_CHANGE_DENIED')).toMatchObject({
      resourceType: 'legal_document',
      requestedAction: 'manage_legal_document',
      result: 'denied',
      reason: 'MISSING_PERMISSION',
      permissionKey: 'system.legal.manage',
    });
  });
});
