/** Admin data source management. */
import { NextRequest, NextResponse } from 'next/server';
import {
  DataSourceService,
  toDataSourceDto,
} from '@/lib/radio-stations/datasource-service';
import {
  NO_STORE,
  isAdminActor,
  requireAdminActor,
  stationErrorResponse,
} from '@/lib/radio-stations/api';

export async function GET() {
  const actor = await requireAdminActor('analytics.view');
  if (!isAdminActor(actor)) {
    return actor;
  }

  try {
    const sources = await DataSourceService.getSources();
    return NextResponse.json({ sources }, { headers: NO_STORE });
  } catch (error) {
    return stationErrorResponse('data source listing', error);
  }
}

export async function POST(request: NextRequest) {
  const actor = await requireAdminActor('system.settings.manage', request);
  if (!isAdminActor(actor)) {
    return actor;
  }

  try {
    const source = await DataSourceService.createSource(await request.json());
    return NextResponse.json(
      { success: true, source: toDataSourceDto(source) },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    return stationErrorResponse('data source create', error);
  }
}

export async function PATCH(request: NextRequest) {
  const actor = await requireAdminActor('system.settings.manage', request);
  if (!isAdminActor(actor)) {
    return actor;
  }

  try {
    const body = await request.json();
    if (typeof body?.id !== 'string' || !body.id) {
      return NextResponse.json(
        { error: 'VALIDATION_ERROR', message: 'Datenquelle fehlt.' },
        { status: 400, headers: NO_STORE },
      );
    }

    const { id, ...changes } = body;
    const source = await DataSourceService.updateSource(id, changes);
    if (!source) {
      return NextResponse.json(
        { error: 'NOT_FOUND', message: 'Datenquelle nicht gefunden.' },
        { status: 404, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { success: true, source: toDataSourceDto(source) },
      { headers: NO_STORE },
    );
  } catch (error) {
    return stationErrorResponse('data source update', error);
  }
}
