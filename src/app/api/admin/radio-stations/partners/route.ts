/** Admin partner management for directory stations. */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  PartnerService,
  isPartnerStatus,
} from '@/lib/radio-stations/partner-service';
import {
  NO_STORE,
  isAdminActor,
  requireAdminActor,
  stationErrorResponse,
} from '@/lib/radio-stations/api';
import { instantToIso } from '@/lib/radio-stations/policy';

const partnerSchema = z.object({
  stationId: z.string().min(1),
  status: z.string().trim(),
});

export async function GET() {
  const actor = await requireAdminActor();
  if (!isAdminActor(actor)) {
    return actor;
  }

  try {
    const stations = await PartnerService.listForAdmin();
    return NextResponse.json(
      {
        stations: stations
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((station) => ({
            id: station.id,
            name: station.name,
            country: station.country,
            status: station.status,
            partnerStatus: station.partnerStatus,
            isVerifiedPartner: station.isVerifiedPartner,
            publishedAt: instantToIso(station.publishedAt),
          })),
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return stationErrorResponse('partner listing', error);
  }
}

export async function PATCH(request: NextRequest) {
  const actor = await requireAdminActor('radio_stations.moderate', request);
  if (!isAdminActor(actor)) {
    return actor;
  }

  try {
    const body = partnerSchema.parse(await request.json());
    if (!isPartnerStatus(body.status)) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'Unbekannter Partnerstatus.' },
        { status: 400, headers: NO_STORE },
      );
    }

    await PartnerService.setPartnerStatus(body.stationId, body.status, actor.userId);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return stationErrorResponse('partner update', error);
  }
}
