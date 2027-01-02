/** Signed-in account API for own station submissions. */
import { NextRequest, NextResponse } from 'next/server';
import { RadioStationService } from '@/lib/radio-stations/service';
import { toUserStation } from '@/lib/radio-stations/policy';
import { stationErrorResponse, NO_STORE } from '@/lib/radio-stations/api';
import { getServerAuthSession } from '@/lib/server-auth';
import { getRequestLocale } from '@/i18n/server';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { isStrictSameOriginRequest, strictOriginErrorResponse } from '@/lib/api-response';

export async function GET() {
  try {
    const session = await getServerAuthSession();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'UNAUTHORIZED', message: 'Anmeldung erforderlich.' },
        { status: 401, headers: NO_STORE },
      );
    }

    const overview = await RadioStationService.getUserOverview(session.user.id);
    return NextResponse.json(
      {
        stations: overview.map((entry) => toUserStation(entry.station, entry.submission)),
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return stationErrorResponse('own stations', error);
  }
}

export async function POST(request: NextRequest) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return strictOriginErrorResponse();
    }

    const session = await getServerAuthSession();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'UNAUTHORIZED', message: 'Anmeldung erforderlich.' },
        { status: 401, headers: NO_STORE },
      );
    }

    const limited = await enforceRateLimits([
      { scope: 'stationSubmissionAccount', identifier: session.user.id },
    ]);
    if (limited) {
      return limited;
    }

    const body = await request.json();
    const locale = await getRequestLocale();
    const { station } = await RadioStationService.createStation(body, {
      userId: session.user.id,
      locale,
    });

    return NextResponse.json(
      { success: true, id: station.id, slug: station.slug, status: station.status },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    return stationErrorResponse('own submission', error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    if (!isStrictSameOriginRequest(request)) {
      return strictOriginErrorResponse();
    }

    const session = await getServerAuthSession();
    if (!session?.user?.id) {
      return NextResponse.json(
        { error: 'UNAUTHORIZED', message: 'Anmeldung erforderlich.' },
        { status: 401, headers: NO_STORE },
      );
    }

    const body = await request.json();
    if (body?.action !== 'WITHDRAW' || typeof body?.stationId !== 'string') {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'Ungültige Aktion.' },
        { status: 400, headers: NO_STORE },
      );
    }

    await RadioStationService.withdrawStation(body.stationId, session.user.id);
    return NextResponse.json({ success: true }, { headers: NO_STORE });
  } catch (error) {
    return stationErrorResponse('withdraw station', error);
  }
}
