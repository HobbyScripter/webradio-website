/**
 * @jest-environment node
 *
 * Database service rules: anonymous submissions, public visibility, withdrawal,
 * the append-only moderation history, suspension and lift behaviour.
 */
import 'temporal-polyfill/global';

jest.mock('@/lib/db', () => {
  const { fakeDb } = require('../test-support/fake-db');
  return { db: fakeDb };
});

jest.mock('../notification-service', () => ({
  resolveSubmissionRecipient: jest.fn(async () => ({
    email: 'submitter@example.com',
    locale: 'de',
  })),
  NotificationService: {
    sendSubmissionNotification: jest.fn(async () => null),
    sendStatusChangeNotification: jest.fn(async () => null),
    sendModerationMessage: jest.fn(async () => null),
    sendRejectionNotification: jest.fn(async () => null),
    sendSuspensionNotification: jest.fn(async () => null),
    sendSuspensionLiftedNotification: jest.fn(async () => null),
  },
}));

import {
  RadioStationService,
  StationForbiddenError,
  StationValidationError,
} from '../service';
import { NotificationService } from '../notification-service';
import { fakeDb, resetFakeDb } from '../test-support/fake-db';

const tables = fakeDb.orm.public;

const baseInput = {
  name: 'Radio Nordsee',
  description: 'Freies Radio',
  country: 'de',
  language: 'DE',
  genre: 'Rock',
  submittedAsSelf: true,
};

async function seedStation(overrides: Record<string, unknown> = {}) {
  return tables.RadioStation.create({
    name: 'Seed Station',
    slug: 'seed-station',
    country: 'DE',
    status: 'PUBLISHED',
    ...overrides,
  });
}

async function seedSubmission(stationId: string, overrides: Record<string, unknown> = {}) {
  return tables.RadioStationSubmission.create({
    stationId,
    status: 'SUBMITTED',
    ...overrides,
  });
}

beforeEach(() => {
  resetFakeDb();
  jest.clearAllMocks();
});

describe('createStation', () => {
  it('creates a submitted station and submission for a signed-in account', async () => {
    const { station, submission } = await RadioStationService.createStation(baseInput, {
      userId: 'user-1',
      locale: 'de',
    });

    expect(station.status).toBe('SUBMITTED');
    expect(station.slug).toBe('radio-nordsee');
    expect(station.country).toBe('DE');
    expect(station.language).toBe('de');
    expect(station.submittedBy).toBe('user-1');
    expect(submission.userId).toBe('user-1');
    expect(submission.locale).toBe('de');
    expect(NotificationService.sendSubmissionNotification).toHaveBeenCalledWith(
      expect.objectContaining({ stationName: 'Radio Nordsee' }),
    );
  });

  it('accepts an anonymous submission with a contact address', async () => {
    const { station, submission } = await RadioStationService.createStation({
      ...baseInput,
      contactEmail: 'anon@example.com',
      contactName: 'Anon',
    });

    expect(station.submittedBy).toBeNull();
    expect(submission.userId).toBeNull();
    expect(submission.contactEmail).toBe('anon@example.com');
    expect(submission.contactName).toBe('Anon');
  });

  it('rejects an anonymous submission without a contact address', async () => {
    await expect(RadioStationService.createStation(baseInput)).rejects.toBeInstanceOf(
      StationValidationError,
    );
    expect(tables.RadioStation.rows).toHaveLength(0);
    expect(tables.RadioStationSubmission.rows).toHaveLength(0);
  });

  it('rejects an invalid stream URL before writing anything', async () => {
    await expect(
      RadioStationService.createStation(
        { ...baseInput, streamUrl: 'http://169.254.169.254/latest/meta-data' },
        { userId: 'user-1' },
      ),
    ).rejects.toBeInstanceOf(StationValidationError);

    expect(tables.RadioStation.rows).toHaveLength(0);
  });

  it('generates unique slugs for identical names', async () => {
    const first = await RadioStationService.createStation(baseInput, { userId: 'user-1' });
    const second = await RadioStationService.createStation(baseInput, { userId: 'user-2' });

    expect(first.station.slug).toBe('radio-nordsee');
    expect(second.station.slug).toBe('radio-nordsee-2');
  });

  it('does not lose the submission when the notification fails', async () => {
    (NotificationService.sendSubmissionNotification as jest.Mock).mockRejectedValueOnce(
      new Error('smtp down'),
    );
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);

    const { station } = await RadioStationService.createStation(baseInput, { userId: 'user-1' });

    expect(station.id).toBeDefined();
    expect(tables.RadioStation.rows).toHaveLength(1);
    spy.mockRestore();
  });
});

describe('public visibility', () => {
  it('returns published stations only, without internal fields', async () => {
    await seedStation({ name: 'Published', slug: 'published' });
    await seedStation({ name: 'Withdrawn', slug: 'withdrawn', status: 'WITHDRAWN' });
    await seedStation({ name: 'Rejected', slug: 'rejected', status: 'REJECTED' });
    await seedStation({ name: 'Suspended', slug: 'suspended', status: 'SUSPENDED' });

    const stations = await RadioStationService.getPublicStations();

    expect(stations.map((station) => station.name)).toEqual(['Published']);
    const keys = Object.keys(stations[0]!);
    expect(keys).not.toContain('submittedBy');
    expect(keys).not.toContain('partnerStatus');
    expect(keys).not.toContain('suspendedAt');
    expect(keys).not.toContain('moderationNote');
  });

  it('hides a withdrawn station on its detail page', async () => {
    await seedStation({ slug: 'gone', status: 'WITHDRAWN' });
    await expect(RadioStationService.getStationBySlug('gone')).resolves.toBeNull();
  });

  it('returns the detail for a published station', async () => {
    await seedStation({ slug: 'live', name: 'Live Radio' });
    const station = await RadioStationService.getStationBySlug('live');
    expect(station?.name).toBe('Live Radio');
  });

  it('filters by country, language and free-text search', async () => {
    await seedStation({ name: 'Dutch FM', slug: 'dutch', country: 'NL', language: 'nl' });
    await seedStation({ name: 'German FM', slug: 'german', country: 'DE', language: 'de' });

    const byCountry = await RadioStationService.getPublicStations({ country: 'nl' });
    expect(byCountry.map((station) => station.name)).toEqual(['Dutch FM']);

    const byLanguage = await RadioStationService.getPublicStations({ language: 'de' });
    expect(byLanguage.map((station) => station.name)).toEqual(['German FM']);

    const bySearch = await RadioStationService.getPublicStations({ q: 'dutch' });
    expect(bySearch.map((station) => station.name)).toEqual(['Dutch FM']);
  });
});

describe('withdrawStation', () => {
  it('hides the station from the public listing and records the action', async () => {
    const station = await seedStation({ slug: 'mine', submittedBy: 'owner-1' });
    await seedSubmission(station.id);

    const updated = await RadioStationService.withdrawStation(station.id, 'owner-1');

    expect(updated.status).toBe('WITHDRAWN');
    expect(await RadioStationService.getPublicStations()).toHaveLength(0);
    expect(await RadioStationService.getStationBySlug('mine')).toBeNull();
    expect(tables.RadioStationModeration.rows[0]).toMatchObject({
      stationId: station.id,
      action: 'WITHDRAWN',
      performedBy: 'owner-1',
    });
    expect(tables.RadioStationSubmission.rows[0].status).toBe('WITHDRAWN');
  });

  it('refuses to withdraw another account’s station', async () => {
    const station = await seedStation({ submittedBy: 'owner-1' });
    await expect(
      RadioStationService.withdrawStation(station.id, 'intruder'),
    ).rejects.toBeInstanceOf(StationForbiddenError);
    expect(tables.RadioStation.rows[0].status).toBe('PUBLISHED');
  });
});

describe('moderateStation', () => {
  async function submittedSetup() {
    const station = await seedStation({
      slug: 'candidate',
      name: 'Candidate FM',
      status: 'SUBMITTED',
      submittedBy: 'owner-1',
    });
    const submission = await seedSubmission(station.id, { userId: 'owner-1' });
    return { station, submission };
  }

  it('publishes on approval and keeps a history row', async () => {
    const { station } = await submittedSetup();

    const updated = await RadioStationService.moderateStation({
      stationId: station.id,
      action: 'APPROVE',
      reason: 'Alles vollständig',
      internalNote: 'Geprüft',
      performedBy: 'admin-1',
    });

    expect(updated.status).toBe('PUBLISHED');
    expect(updated.publishedAt).not.toBeNull();
    expect(tables.RadioStationModeration.rows).toHaveLength(1);
    expect(tables.RadioStationModeration.rows[0]).toMatchObject({
      action: 'APPROVE',
      internalNote: 'Geprüft',
      performedBy: 'admin-1',
    });
    expect(tables.RadioStationSubmission.rows[0].status).toBe('PUBLISHED');
    expect(NotificationService.sendStatusChangeNotification).toHaveBeenCalled();
  });

  it('requires a public reason for a rejection', async () => {
    const { station } = await submittedSetup();

    await expect(
      RadioStationService.moderateStation({
        stationId: station.id,
        action: 'REJECT',
        performedBy: 'admin-1',
      }),
    ).rejects.toBeInstanceOf(StationValidationError);
  });

  it('rejects with a reason, stores it and notifies the submitter', async () => {
    const { station } = await submittedSetup();

    await RadioStationService.moderateStation({
      stationId: station.id,
      action: 'REJECT',
      reason: 'Stream nicht erreichbar',
      performedBy: 'admin-1',
    });

    expect(tables.RadioStation.rows[0].status).toBe('REJECTED');
    expect(tables.RadioStationSubmission.rows[0].rejectionReason).toBe(
      'Stream nicht erreichbar',
    );
    expect(NotificationService.sendRejectionNotification).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'Stream nicht erreichbar' }),
    );
  });

  it('suspends and later lifts while keeping both records', async () => {
    const { station } = await submittedSetup();
    await RadioStationService.moderateStation({
      stationId: station.id,
      action: 'APPROVE',
      performedBy: 'admin-1',
    });

    const until = Temporal.Instant.from('2027-01-31T23:59:59Z');
    await RadioStationService.moderateStation({
      stationId: station.id,
      action: 'SUSPEND',
      reason: 'Urheberrechtsverstoß',
      suspendedUntil: until,
      performedBy: 'admin-1',
    });

    expect(tables.RadioStation.rows[0].status).toBe('SUSPENDED');
    expect(tables.RadioStationSuspension.rows).toHaveLength(1);
    expect(await RadioStationService.getPublicStations()).toHaveLength(0);
    expect(NotificationService.sendSuspensionNotification).toHaveBeenCalled();

    const lifted = await RadioStationService.moderateStation({
      stationId: station.id,
      action: 'LIFT_SUSPENSION',
      performedBy: 'admin-2',
    });

    expect(lifted.status).toBe('PUBLISHED');
    expect(tables.RadioStationSuspension.rows).toHaveLength(1);
    expect(tables.RadioStationSuspension.rows[0].liftedAt).not.toBeNull();
    expect(tables.RadioStationSuspension.rows[0].liftedBy).toBe('admin-2');
    expect(tables.RadioStationModeration.rows).toHaveLength(3);
    expect(NotificationService.sendSuspensionLiftedNotification).toHaveBeenCalled();
  });

  it('creates a moderation message and status on a question', async () => {
    const { station, submission } = await submittedSetup();

    await RadioStationService.moderateStation({
      stationId: station.id,
      action: 'REQUEST_INFORMATION',
      message: 'Bitte bestätige die Stream-Adresse.',
      performedBy: 'admin-1',
    });

    expect(tables.RadioStation.rows[0].status).toBe('NEEDS_INFORMATION');
    expect(tables.RadioStationMessage.rows[0]).toMatchObject({
      submissionId: submission.id,
      sender: 'MODERATOR',
      message: 'Bitte bestätige die Stream-Adresse.',
    });
    expect(NotificationService.sendModerationMessage).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'Bitte bestätige die Stream-Adresse.' }),
    );
  });

  it('archives without deleting earlier decisions', async () => {
    const { station } = await submittedSetup();
    await RadioStationService.moderateStation({
      stationId: station.id,
      action: 'APPROVE',
      performedBy: 'admin-1',
    });
    await RadioStationService.moderateStation({
      stationId: station.id,
      action: 'ARCHIVE',
      performedBy: 'admin-1',
    });

    expect(tables.RadioStation.rows[0].status).toBe('ARCHIVED');
    expect(tables.RadioStationModeration.rows.map((row) => row.action)).toEqual([
      'APPROVE',
      'ARCHIVE',
    ]);
  });
});

describe('admin and user views', () => {
  it('exposes the internal note to admins only', async () => {
    const station = await seedStation({ status: 'REJECTED' });
    await tables.RadioStationModeration.create({
      stationId: station.id,
      action: 'REJECT',
      reason: 'Unvollständig',
      internalNote: 'Verdacht auf Spam',
      performedBy: 'admin-1',
    });

    const adminView = await RadioStationService.getStationHistory(station.id);
    expect(adminView?.moderation[0]?.internalNote).toBe('Verdacht auf Spam');

    const publicView = await RadioStationService.getPublicStations();
    expect(JSON.stringify(publicView)).not.toContain('Verdacht auf Spam');
  });

  it('returns own stations with the moderation thread for the account page', async () => {
    const station = await seedStation({ submittedBy: 'owner-1' });
    const submission = await seedSubmission(station.id, { userId: 'owner-1' });
    await tables.RadioStationMessage.create({
      submissionId: submission.id,
      sender: 'MODERATOR',
      userId: 'admin-1',
      message: 'Bitte ergänzen.',
    });

    const overview = await RadioStationService.getUserOverview('owner-1');

    expect(overview).toHaveLength(1);
    expect(overview[0]!.submission?.messages[0]?.message).toBe('Bitte ergänzen.');
  });
});
