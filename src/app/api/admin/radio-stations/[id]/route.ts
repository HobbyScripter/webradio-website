/** Admin-only station detail with the complete, append-only history. */
import { NextResponse } from 'next/server';
import { RadioStationService } from '@/lib/radio-stations/service';
import {
  NO_STORE,
  isAdminActor,
  requireAdminActor,
  stationErrorResponse,
} from '@/lib/radio-stations/api';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await requireAdminActor();
  if (!isAdminActor(actor)) {
    return actor;
  }

  try {
    const { id } = await context.params;
    const station = await RadioStationService.getStationHistory(id);
    if (!station) {
      return NextResponse.json(
        { error: 'NOT_FOUND', message: 'Sender nicht gefunden.' },
        { status: 404, headers: NO_STORE },
      );
    }
    return NextResponse.json({ station }, { headers: NO_STORE });
  } catch (error) {
    return stationErrorResponse('admin station history', error);
  }
}
