import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import {
  isValidLoopbackRedirectUri,
  validateAuthorizeQuery,
} from '@/lib/desktop/validation';
import {
  createDesktopAuthRequest,
  getActiveDesktopClientForAuthorize,
  recordDesktopRejected,
} from '@/lib/desktop/service';
import { getServerAuthSession } from '@/lib/server-auth';
import { getClientIp, consumeRateLimitSafely } from '@/lib/rate-limit';
import { DEFAULT_LOCALE, parseLocale } from '@/i18n/config';
import DesktopAuthorizeForm from '@/components/account/DesktopAuthorizeForm';

export const metadata: Metadata = {
  title: 'Desktop-App verknüpfen',
  robots: { index: false, follow: false },
};

export const instant = false;

type PageProps = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function DesktopAuthorizePage({ params, searchParams }: PageProps) {
  const locale = parseLocale((await params).locale) ?? DEFAULT_LOCALE;
  const query = await searchParams;
  const queryString = new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      typeof value === 'string' ? [[key, value] as [string, string]] : [],
    ),
  ).toString();
  const localPath = `/${locale}/account/desktop/authorize${queryString ? `?${queryString}` : ''}`;

  const session = await getServerAuthSession();
  if (!session?.user) {
    redirect(`/${locale}/auth/login?callbackUrl=${encodeURIComponent(localPath)}`);
  }

  const headerBag = await headers();
  const ipAddress = getClientIp(headerBag);
  const rateLimit = await consumeRateLimitSafely({
    scope: 'desktopAuthorize',
    identifier: ipAddress ?? `user:${session.user.id}`,
  });
  if (!rateLimit.allowed) {
    await recordDesktopRejected(session.user.id, { reason: 'rate_limited', stage: 'consent_page' });
    return (
      <DesktopAuthorizeForm mode="error" reason="rate_limited" />
    );
  }

  const validated = validateAuthorizeQuery(query);
  if (!validated.ok) {
    await recordDesktopRejected(session.user.id, {
      reason: validated.code,
      stage: 'consent_page',
    });
    return <DesktopAuthorizeForm mode="error" reason="invalid" />;
  }

  let client;
  try {
    client = await getActiveDesktopClientForAuthorize(
      validated.clientId,
      validated.scope,
      validated.appVersion,
    );
  } catch {
    await recordDesktopRejected(session.user.id, {
      clientId: validated.clientId,
      reason: 'invalid_client',
      stage: 'consent_page',
    });
    return <DesktopAuthorizeForm mode="error" reason="invalid" />;
  }

  const userAgent = headerBag.get('user-agent');
  let request;
  try {
    request = await createDesktopAuthRequest({
      userId: session.user.id,
      webSessionId: session.session.id,
      clientId: validated.clientId,
      redirectUri: validated.redirectUri,
      scope: validated.scope,
      state: validated.state,
      codeChallenge: validated.codeChallenge,
      deviceName: validated.deviceName,
      platform: validated.platform,
      appVersion: validated.appVersion,
      ipAddress,
      userAgent: userAgent ? userAgent.slice(0, 300) : null,
    });
  } catch {
    return <DesktopAuthorizeForm mode="error" reason="invalid" />;
  }

  if (!isValidLoopbackRedirectUri(request.redirectUri)) {
    return <DesktopAuthorizeForm mode="error" reason="invalid" />;
  }
  const callbackHost = new URL(request.redirectUri).host;

  return (
    <DesktopAuthorizeForm
      mode="ready"
      requestId={request.id}
      state={validated.state}
      appName={client.name}
      deviceName={request.deviceName}
      platform={request.platform}
      appVersion={request.appVersion}
      callbackHost={callbackHost}
    />
  );
}
