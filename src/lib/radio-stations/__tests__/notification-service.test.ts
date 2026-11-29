/**
 * @jest-environment node
 */
import 'temporal-polyfill/global';

jest.mock('@/lib/email', () => ({
  sendTransactionalEmail: jest.fn(async () => ({ delivered: true, mode: 'resend' })),
}));

jest.mock('@/lib/db', () => {
  const { fakeDb } = require('../test-support/fake-db');
  return { db: fakeDb };
});

import { sendTransactionalEmail } from '@/lib/email';
import {
  NotificationService,
  resolveSubmissionRecipient,
} from '../notification-service';
import { fakeDb, resetFakeDb } from '../test-support/fake-db';

const send = sendTransactionalEmail as jest.Mock;
const tables = fakeDb.orm.public;

const recipient = { email: 'owner@example.com', name: 'Kim', locale: 'de' };

beforeEach(() => {
  resetFakeDb();
  jest.clearAllMocks();
  send.mockResolvedValue({ delivered: true, mode: 'resend' });
});

describe('submission notification', () => {
  it('writes a German message that explains the next step', async () => {
    await NotificationService.sendSubmissionNotification({
      stationName: 'Radio Nordsee',
      recipient,
    });

    expect(send).toHaveBeenCalledTimes(1);
    const message = send.mock.calls[0][0];
    expect(message.to).toBe('owner@example.com');
    expect(message.subject).toContain('Radio Nordsee');
    expect(message.subject).toContain('eingereicht');
    expect(message.text).toContain('Hallo Kim,');
    expect(message.text).toContain('vielen Dank für deine Einreichung');
    expect(message.text).toContain('WebRadio-Team');
  });

  it('writes Dutch for a Dutch submission', async () => {
    await NotificationService.sendSubmissionNotification({
      stationName: 'Radio Noordzee',
      recipient: { ...recipient, locale: 'nl', name: null },
    });

    const message = send.mock.calls[0][0];
    expect(message.subject).toContain('aangemeld');
    expect(message.text).toContain('bedankt voor je aanmelding');
  });

  it('falls back to German for an unsupported language code', async () => {
    await NotificationService.sendSubmissionNotification({
      stationName: 'Radio X',
      recipient: { ...recipient, locale: 'pt' },
    });

    expect(send.mock.calls[0][0].text).toContain('vielen Dank');
  });
});

describe('decision notifications', () => {
  it('names the new public status', async () => {
    await NotificationService.sendStatusChangeNotification({
      stationName: 'Radio Nordsee',
      status: 'PUBLISHED',
      recipient,
    });

    const message = send.mock.calls[0][0];
    expect(message.subject).toContain('Veröffentlicht');
    expect(message.text).toContain('Veröffentlicht');
  });

  it('includes the rejection reason', async () => {
    await NotificationService.sendRejectionNotification({
      stationName: 'Radio Nordsee',
      reason: 'Stream nicht erreichbar',
      recipient,
    });

    expect(send.mock.calls[0][0].text).toContain('Stream nicht erreichbar');
  });

  it('includes the moderation question', async () => {
    await NotificationService.sendModerationMessage({
      stationName: 'Radio Nordsee',
      message: 'Bitte bestätige die Stream-Adresse.',
      recipient,
    });

    expect(send.mock.calls[0][0].text).toContain('Bitte bestätige die Stream-Adresse.');
  });

  it('includes the suspension reason and end date', async () => {
    await NotificationService.sendSuspensionNotification({
      stationName: 'Radio Nordsee',
      reason: 'Urheberrechtsverstoß',
      suspendedUntil: Temporal.Instant.from('2027-01-31T12:00:00Z'),
      recipient,
    });

    const text = send.mock.calls[0][0].text;
    expect(text).toContain('Urheberrechtsverstoß');
    expect(text).toContain('Sperre bis:');
    expect(text).toContain('2027');
  });

  it('confirms a lifted suspension', async () => {
    await NotificationService.sendSuspensionLiftedNotification({
      stationName: 'Radio Nordsee',
      recipient,
    });

    expect(send.mock.calls[0][0].text).toContain('Sperre');
    expect(send.mock.calls[0][0].text).toContain('aufgehoben');
  });
});

describe('delivery behaviour', () => {
  it('returns null and does not throw when the provider fails', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    send.mockRejectedValueOnce(new Error('provider down'));

    const result = await NotificationService.sendSubmissionNotification({
      stationName: 'Radio Nordsee',
      recipient,
    });

    expect(result).toBeNull();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it('does nothing without an address', async () => {
    const result = await NotificationService.sendSubmissionNotification({
      stationName: 'Radio Nordsee',
      recipient: { email: '', locale: 'de' },
    });

    expect(result).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('resolveSubmissionRecipient', () => {
  it('prefers the verified account address and language', async () => {
    await tables.User.create({
      email: 'account@example.com',
      name: 'Account',
      locale: 'nl',
    });

    const rows = tables.User.rows as Array<{ id: string }>;
    const resolved = await resolveSubmissionRecipient({
      userId: rows[0]!.id,
      contactEmail: 'anonymous@example.com',
      locale: 'de',
    });

    expect(resolved).toEqual(
      expect.objectContaining({ email: 'account@example.com', locale: 'nl' }),
    );
  });

  it('falls back to the anonymous contact address', async () => {
    const resolved = await resolveSubmissionRecipient({
      contactEmail: 'anon@example.com',
      contactName: 'Anon',
      locale: 'de',
    });

    expect(resolved).toEqual(
      expect.objectContaining({ email: 'anon@example.com', name: 'Anon', locale: 'de' }),
    );
  });

  it('returns null when neither is available', async () => {
    await expect(resolveSubmissionRecipient({})).resolves.toBeNull();
  });
});
