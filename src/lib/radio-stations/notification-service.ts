/**
 * Station directory notifications.
 *
 * Every message is plain text, in the language of the submission, and built
 * from the same catalogues as the UI. Delivery goes through the shared
 * transactional mail module, so a paused/unconfigured deployment fails in a
 * controlled way instead of pretending the mail was sent.
 *
 * Notifications are advisory: the station service never lets a mail failure
 * roll back a moderation decision or a submission.
 */
import { DEFAULT_LOCALE, parseLocale, type Locale } from '@/i18n/config';
import { getTranslator } from '@/i18n/messages';
import { sendTransactionalEmail, type EmailDeliveryResult } from '@/lib/email';
import { db } from '@/lib/db';
import type { Models } from '../../../prisma/contract.d';

export type StationStatus = Models.public_RadioStation['status'];

export type NotificationRecipient = {
  email: string;
  name?: string | null;
  locale?: string | null;
};

export type NotificationResult = EmailDeliveryResult | null;

function resolveLocale(raw: string | null | undefined): Locale {
  return parseLocale(raw) ?? DEFAULT_LOCALE;
}

function formatDate(locale: Locale, value: Temporal.Instant | Date | null | undefined): string {
  if (!value) {
    return '';
  }
  const date = value instanceof Date ? value : new Date(Number(value.epochMilliseconds));
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function composeText(locale: Locale, body: string, name?: string | null): string {
  const t = getTranslator(locale);
  const greeting = name ? `${t('emails.greeting')} ${name},` : `${t('emails.greeting')},`;
  return [greeting, '', body, '', t('emails.signature'), '', t('emails.automated')].join('\n');
}

async function deliver(input: {
  recipient: NotificationRecipient;
  subject: string;
  body: string;
  locale: Locale;
}): Promise<NotificationResult> {
  if (!input.recipient.email) {
    return null;
  }

  try {
    return await sendTransactionalEmail({
      to: input.recipient.email,
      subject: input.subject,
      text: composeText(input.locale, input.body, input.recipient.name),
    });
  } catch (error) {
    // Never include the address or the message body in the log.
    console.error(
      '[radio-stations] notification delivery failed',
      error instanceof Error ? error.name : 'unknown',
    );
    return null;
  }
}

/**
 * Resolve who must be informed about a submission: the linked account wins
 * (it is verified and carries the account language), otherwise the contact
 * address given with an anonymous submission is used.
 */
export async function resolveSubmissionRecipient(input: {
  userId?: string | null;
  contactEmail?: string | null;
  contactName?: string | null;
  locale?: string | null;
}): Promise<NotificationRecipient | null> {
  if (input.userId) {
    const user = await db.orm.public.User.first({ id: input.userId });
    if (user?.email) {
      return { email: user.email, name: user.name, locale: user.locale ?? input.locale };
    }
  }

  if (input.contactEmail) {
    return { email: input.contactEmail, name: input.contactName, locale: input.locale };
  }

  return null;
}

export class NotificationService {
  static async sendSubmissionNotification(input: {
    stationName: string;
    recipient: NotificationRecipient;
  }): Promise<NotificationResult> {
    const locale = resolveLocale(input.recipient.locale);
    const t = getTranslator(locale);
    return deliver({
      recipient: input.recipient,
      locale,
      subject: t('radioStation.emails.submissionSubject', { station: input.stationName }),
      body: t('radioStation.emails.submissionBody', { station: input.stationName }),
    });
  }

  static async sendStatusChangeNotification(input: {
    stationName: string;
    status: StationStatus;
    recipient: NotificationRecipient;
  }): Promise<NotificationResult> {
    const locale = resolveLocale(input.recipient.locale);
    const t = getTranslator(locale);
    const statusLabel = t(`radioStation.status.${input.status}`);
    return deliver({
      recipient: input.recipient,
      locale,
      subject: t('radioStation.emails.statusSubject', {
        station: input.stationName,
        status: statusLabel,
      }),
      body: t('radioStation.emails.statusBody', {
        station: input.stationName,
        status: statusLabel,
      }),
    });
  }

  static async sendModerationMessage(input: {
    stationName: string;
    message: string;
    recipient: NotificationRecipient;
  }): Promise<NotificationResult> {
    const locale = resolveLocale(input.recipient.locale);
    const t = getTranslator(locale);
    return deliver({
      recipient: input.recipient,
      locale,
      subject: t('radioStation.emails.questionSubject', { station: input.stationName }),
      body: t('radioStation.emails.questionBody', {
        station: input.stationName,
        message: input.message,
      }),
    });
  }

  static async sendRejectionNotification(input: {
    stationName: string;
    reason: string;
    recipient: NotificationRecipient;
  }): Promise<NotificationResult> {
    const locale = resolveLocale(input.recipient.locale);
    const t = getTranslator(locale);
    return deliver({
      recipient: input.recipient,
      locale,
      subject: t('radioStation.emails.rejectionSubject', { station: input.stationName }),
      body: t('radioStation.emails.rejectionBody', {
        station: input.stationName,
        reason: input.reason,
      }),
    });
  }

  static async sendSuspensionNotification(input: {
    stationName: string;
    reason: string;
    suspendedUntil?: Temporal.Instant | Date | null;
    recipient: NotificationRecipient;
  }): Promise<NotificationResult> {
    const locale = resolveLocale(input.recipient.locale);
    const t = getTranslator(locale);
    const until = formatDate(locale, input.suspendedUntil);
    const body = [
      t('radioStation.emails.suspensionBody', {
        station: input.stationName,
        reason: input.reason,
      }),
      until ? t('radioStation.emails.untilLabel', { date: until }) : '',
    ]
      .filter(Boolean)
      .join('\n');

    return deliver({
      recipient: input.recipient,
      locale,
      subject: t('radioStation.emails.suspensionSubject', { station: input.stationName }),
      body,
    });
  }

  static async sendSuspensionLiftedNotification(input: {
    stationName: string;
    recipient: NotificationRecipient;
  }): Promise<NotificationResult> {
    const locale = resolveLocale(input.recipient.locale);
    const t = getTranslator(locale);
    return deliver({
      recipient: input.recipient,
      locale,
      subject: t('radioStation.emails.liftSubject', { station: input.stationName }),
      body: t('radioStation.emails.liftBody', { station: input.stationName }),
    });
  }
}
