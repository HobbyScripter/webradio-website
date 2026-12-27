import { NextResponse } from 'next/server';
import { errorResponse, noStoreJson, readJsonObject } from '@/lib/api-response';
import { authorizeAdminMutation } from '@/lib/admin-api';
import { decideCatalogEntry } from '@/lib/developer-catalog-service';
import { moderationDecisionSchema } from '@/lib/validations';
import { getClientIp } from '@/lib/rate-limit';
import { revalidateCatalogue } from '@/lib/revalidate';

/**
 * POST /api/admin/moderation/decision
 *
 * The service re-checks the admin role, locks the target row and requires the
 * submission to still be PENDING_REVIEW, so stale or duplicated decisions are
 * rejected with 409.
 */
export async function POST(request: Request) {
  const authorized = await authorizeAdminMutation(request, 'moderationDecision', 'moderation.decide');
  if ('response' in authorized) {
    return authorized.response;
  }

  const parsed = await readJsonObject(request);
  if ('response' in parsed) {
    return parsed.response;
  }

  const body = moderationDecisionSchema.safeParse(parsed.body);
  if (!body.success) {
    return NextResponse.json(
      {
        error: 'VALIDATION_ERROR',
        message: 'Ungültige Entscheidung.',
        fields: body.error.flatten().fieldErrors,
      },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const result = await decideCatalogEntry({
      actorId: authorized.user.id,
      kind: body.data.targetType,
      entryId: body.data.targetId,
      decision: body.data.decision,
      notes: body.data.notes,
      ipAddress: getClientIp(request.headers) ?? undefined,
      userAgent: request.headers.get('user-agent') ?? undefined,
    });
    // Public list, detail and homepage reads are tagged, so the decision is
    // visible on the next request instead of after the cache lifetime.
    revalidateCatalogue(body.data.targetType);
    return noStoreJson({ decision: result });
  } catch (error) {
    return errorResponse('api:admin:moderation:decision', error);
  }
}
