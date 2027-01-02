/**
 * Public station directory API.
 *
 * `GET` returns published stations only, mapped through the public DTO.
 * `POST` accepts a submission with or without an account: the user id comes
 * from the validated session when present, otherwise the submission is
 * anonymous and must name a contact address. Anonymous submissions are rate
 * limited per client IP.
 */
import { NextRequest, NextResponse } from 'next/server';
import { RadioStationService } from '@/lib/radio-stations/service';
import { stationErrorResponse, NO_STORE } from '@/lib/radio-stations/api';
import { getServerAuthSession } from '@/lib/server-auth';
import { getRequestLocale } from '@/i18n/server';
import { isLocale } from '@/i18n/config';
import { getClientIp } from '@/lib/rate-limit';
import { enforceRateLimits } from '@/lib/rate-limit-http';
import { isStrictSameOriginRequest, strictOriginErrorResponse } from '@/lib/api-response';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const stations = await RadioStationService.getPublicStations({
      country: searchParams.get('country') ?? undefined,
      language: searchParams.get('language') ?? undefined,
      genre: searchParams.get('genre') ?? undefined,
      type: searchParams.get('type') ?? undefined,
      q: searchParams.get('q') ?? undefined,
    });

    return NextResponse.json(
      { stations },
      { headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' } },
    );
  } catch (error) {
    return stationErrorResponse('public listing', error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getServerAuthSession();
    const userId = session?.user?.id ?? null;
    if (userId && !isStrictSameOriginRequest(request)) {
      return strictOriginErrorResponse();
    }

    // A trustworthy client IP only exists behind a configured proxy; without
    // one, anonymous submissions are not put into a shared global bucket (that
    // would throttle every visitor at once). Signed-in submissions are always
    // limited per account.
    const clientIp = userId ? null : getClientIp(request.headers);
    const limited = await enforceRateLimits(
      userId
        ? [{ scope: 'stationSubmissionAccount', identifier: userId }]
        : clientIp
          ? [{ scope: 'stationSubmissionIp', identifier: clientIp }]
          : [],
    );
    if (limited) {
      return limited;
    }

    const body = await request.json();
    // The page locale sent by the form wins: the cookie may point at a
    // different language than the page the visitor is actually on.
    const locale = isLocale(body?.locale) ? body.locale : await getRequestLocale();
    const { station } = await RadioStationService.createStation(body, { userId, locale });

    return NextResponse.json(
      {
        success: true,
        id: station.id,
        slug: station.slug,
        status: station.status,
      },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    return stationErrorResponse('public submission', error);
  }
}
