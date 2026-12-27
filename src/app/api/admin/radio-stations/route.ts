/**
 * Admin station API.
 *
 * Both handlers resolve the actor through the validated database session; a
 * role check happens on the server for every request, independent of what the
 * admin UI renders.
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  MODERATION_ACTIONS,
  RadioStationService,
} from '@/lib/radio-stations/service';
import {
  NO_STORE,
  isAdminActor,
  requireAdminActor,
  stationErrorResponse,
} from '@/lib/radio-stations/api';

const STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'PENDING_REVIEW',
  'NEEDS_INFORMATION',
  'CHANGES_REQUESTED',
  'APPROVED',
  'PUBLISHED',
  'REJECTED',
  'SUSPENDED',
  'WITHDRAWN',
  'ARCHIVED',
] as const;

const moderationSchema = z.object({
  stationId: z.string().min(1),
  action: z.enum(MODERATION_ACTIONS),
  reason: z.string().trim().max(500).optional(),
  internalNote: z.string().trim().max(1000).optional(),
  message: z.string().trim().max(2000).optional(),
  suspendedUntil: z.string().trim().min(1).optional(),
});

export async function GET(request: NextRequest) {
  const actor = await requireAdminActor();
  if (!isAdminActor(actor)) {
    return actor;
  }

  try {
    const { searchParams } = new URL(request.url);
    const rawStatus = searchParams.get('status');
    const status =
      rawStatus && (STATUSES as readonly string[]).includes(rawStatus) ? rawStatus : undefined;

    const stations = await RadioStationService.getAdminStations(status);
    return NextResponse.json({ stations }, { headers: NO_STORE });
  } catch (error) {
    return stationErrorResponse('admin listing', error);
  }
}

export async function PATCH(request: NextRequest) {
  const actor = await requireAdminActor('radio_stations.moderate', request);
  if (!isAdminActor(actor)) {
    return actor;
  }

  try {
    const body = moderationSchema.parse(await request.json());

    let suspendedUntil: Temporal.Instant | null = null;
    if (body.suspendedUntil) {
      const millis = new Date(body.suspendedUntil).getTime();
      if (!Number.isFinite(millis)) {
        return NextResponse.json(
          { error: 'VALIDATION_ERROR', message: 'Ungültiges Sperrende.' },
          { status: 400, headers: NO_STORE },
        );
      }
      suspendedUntil = Temporal.Instant.fromEpochMilliseconds(millis);
    }

    await RadioStationService.moderateStation({
      stationId: body.stationId,
      action: body.action,
      reason: body.reason,
      internalNote: body.internalNote,
      message: body.message,
      suspendedUntil,
      performedBy: actor.userId,
    });

    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return stationErrorResponse('moderation', error);
  }
}
