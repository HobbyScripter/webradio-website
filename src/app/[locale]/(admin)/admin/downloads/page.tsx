import type { Metadata } from 'next';
import { getServerAuthSession, sessionHasPermission } from '@/lib/server-auth';
import { hasRole } from '@/lib/roles';
import { redirect } from 'next/navigation';
import Link from '@/i18n/navigation';
import { Container, PageHeader } from '@/components/ui/layout';
import { Badge } from '@/components/ui/badge';
import { formatFileSize, formatDateTime } from '@/lib/format';
import { ShieldIcon } from '@/components/ui/icons';
import {
  getDownloadAnalyticsData,
  type DownloadAnalyticsDashboardData,
} from '@/lib/download-analytics-service';
import SyncButton from './sync-button';

export const metadata: Metadata = {
  title: 'Download Analytics',
  robots: { index: false, follow: false },
};

export default async function DownloadAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const session = await getServerAuthSession();
  if (
    !session?.user ||
    !hasRole(session.user.role, 'ADMIN') ||
    !(await sessionHasPermission('analytics.view'))
  ) {
    redirect('/auth/login?callbackUrl=/admin/downloads');
  }

  const { days: daysParam } = await searchParams;
  const daysBack =
    daysParam === '7'
      ? 7
      : daysParam === '90'
      ? 90
      : daysParam === '180'
      ? 180
      : daysParam === '365'
      ? 365
      : 30;

  let data: DownloadAnalyticsDashboardData | null = null;
  let loadError = false;
  try {
    data = await getDownloadAnalyticsData(daysBack);
  } catch {
    // A missing/unreachable analytics table must not take down the admin area.
    // Log only a stable marker, never connection details.
    console.error('[admin.downloads] analytics unavailable');
    loadError = true;
  }

  if (!data) {
    return (
      <Container className="space-y-8 py-8">
        <PageHeader
          eyebrow="Statistik & Auswertung"
          title="Download Analytics"
          description="Getrennte Erfassung von GitHub Release Downloads (kumulativ) und kontrollierten Website-Download-Aufrufen."
        />
        <section className="rounded-2xl border border-rose-500/20 bg-rose-500/[0.04] p-6 space-y-3">
          <h2 className="text-base font-bold text-white">Statistiken nicht verfügbar</h2>
          <p className="text-sm text-zinc-300">
            {loadError
              ? 'Die Download-Statistiken konnten nicht geladen werden. Die Datenbank ist möglicherweise noch nicht auf dem aktuellen Schema (GitHub- und Download-Tabellen fehlen).'
              : 'Die Download-Statistiken konnten nicht geladen werden.'}
          </p>
          <p className="text-xs text-zinc-500">
            Es werden bewusst keine Ersatzzahlen angezeigt. Nach dem Anwenden der
            Datenbankmigration ist die Seite ohne weiteren Code-Eingriff wieder verfügbar.
          </p>
          <Link
            href="/admin/downloads"
            className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-semibold text-zinc-200 hover:bg-white/[0.08]"
          >
            Erneut versuchen
          </Link>
        </section>
      </Container>
    );
  }

  // Calculate KPIs for selected window
  const totalWindowGitHubDiff = data.dailyHistory.reduce((sum, r) => sum + r.gitHubDifference, 0);
  const avgDailyGitHubDiff =
    data.dailyHistory.length > 0 ? Math.round(totalWindowGitHubDiff / data.dailyHistory.length) : 0;
  const bestGitHubDay = data.dailyHistory.reduce(
    (best, cur) => (cur.gitHubDifference > (best?.gitHubDifference ?? -1) ? cur : best),
    data.dailyHistory[0] ?? null,
  );

  const distinctReleasesCount = new Set(data.assets.map((a) => a.releaseTag)).size;
  const distinctAssetsCount = data.assets.length;

  return (
    <Container className="space-y-10 py-8">
      <PageHeader
        eyebrow="Statistik & Auswertung"
        title="Download Analytics"
        description="Getrennte Erfassung von GitHub Release Downloads (kumulativ) und kontrollierten Website-Download-Aufrufen."
        actions={<SyncButton />}
      />

      {/* 1. Übersicht / Summary Cards */}
      <section aria-labelledby="summary-heading">
        <h2 id="summary-heading" className="sr-only">
          Übersicht der Download-Kennzahlen
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b10] p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              GitHub Downloads gesamt
            </p>
            <p className="mt-2 font-mono text-3xl font-bold text-white">
              {data.summary.totalGitHubDownloads.toLocaleString('de-DE')}
            </p>
            <p className="mt-1 text-xs text-zinc-400">Kumulative Zählerstände laut GitHub</p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b10] p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Website-Aufrufe gesamt
            </p>
            <p className="mt-2 font-mono text-3xl font-bold text-violet-300">
              {data.summary.totalWebsiteDownloads.toLocaleString('de-DE')}
            </p>
            <p className="mt-1 text-xs text-zinc-400">Über /api/downloads weitergeleitet</p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b10] p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Downloads nach Kanal
            </p>
            <div className="mt-2 space-y-1 text-xs">
              <div className="flex justify-between">
                <span className="text-emerald-400 font-medium">Stabil:</span>
                <span className="font-mono font-semibold text-white">
                  {data.summary.channelDownloads.stable.toLocaleString('de-DE')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-purple-400 font-medium">Release Candidate:</span>
                <span className="font-mono font-semibold text-white">
                  {data.summary.channelDownloads.rc.toLocaleString('de-DE')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-amber-400 font-medium">Beta:</span>
                <span className="font-mono font-semibold text-white">
                  {data.summary.channelDownloads.beta.toLocaleString('de-DE')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-rose-400 font-medium">Alpha:</span>
                <span className="font-mono font-semibold text-white">
                  {data.summary.channelDownloads.alpha.toLocaleString('de-DE')}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b10] p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              GitHub-Synchronisierung
            </p>
            <div className="mt-2 flex items-center gap-2">
              <Badge
                tone={
                  data.summary.syncStatus === 'SUCCESS'
                    ? 'success'
                    : data.summary.syncStatus === 'FAILED'
                    ? 'danger'
                    : 'warning'
                }
              >
                {data.summary.syncStatus === 'SUCCESS'
                  ? 'Erfolgreich'
                  : data.summary.syncStatus === 'FAILED'
                  ? 'Fehlgeschlagen'
                  : data.summary.syncStatus === 'RUNNING'
                  ? 'Aktiv'
                  : 'Ausstehend'}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-zinc-400">
              {data.summary.lastSyncedAt
                ? `Zuletzt: ${formatDateTime(data.summary.lastSyncedAt)}`
                : 'Noch kein Sync ausgeführt'}
            </p>
            {data.summary.lastSyncError ? (
              <p className="mt-1 line-clamp-1 text-[11px] text-rose-400" title={data.summary.lastSyncError}>
                {data.summary.lastSyncError}
              </p>
            ) : null}
          </div>
        </div>

        {/* Extended Window KPIs */}
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b10] p-4">
            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Differenz ({daysBack} Tage)
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-emerald-400">
              +{totalWindowGitHubDiff.toLocaleString('de-DE')}
            </p>
            <p className="text-[11px] text-zinc-400">GitHub Zuwachs im Zeitraum</p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b10] p-4">
            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Ø Täglicher Zuwachs
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-white">
              ~{avgDailyGitHubDiff.toLocaleString('de-DE')} / Tag
            </p>
            <p className="text-[11px] text-zinc-400">Durchschnittliche Tagesdifferenz</p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b10] p-4">
            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Bester Download-Tag
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-white">
              {bestGitHubDay && bestGitHubDay.gitHubDifference > 0
                ? `+${bestGitHubDay.gitHubDifference.toLocaleString('de-DE')}`
                : '–'}
            </p>
            <p className="text-[11px] text-zinc-400">
              {bestGitHubDay && bestGitHubDay.gitHubDifference > 0
                ? bestGitHubDay.date
                : 'Keine Tagesdifferenzen'}
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0b0b10] p-4">
            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Releases & Assets
            </p>
            <p className="mt-1 font-mono text-xl font-bold text-white">
              {distinctReleasesCount} <span className="text-xs font-normal text-zinc-400">Releases</span> / {distinctAssetsCount} <span className="text-xs font-normal text-zinc-400">Dateien</span>
            </p>
            <p className="text-[11px] text-zinc-400">Erfasste Download-Artefakte</p>
          </div>
        </div>
      </section>

      {/* 2. Verlauf / Daily History mit Filter */}
      <section aria-labelledby="history-heading" className="space-y-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="history-heading" className="text-lg font-bold text-white">
              Täglicher Verlauf
            </h2>
            <p className="text-xs text-zinc-400">
              Getrennte Darstellung von errechneten GitHub-Tagesdifferenzen und Website-Aufrufen.
            </p>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.02] p-1 text-xs">
            {[7, 30, 90, 180, 365].map((d) => (
              <a
                key={d}
                href={`/admin/downloads?days=${d}`}
                className={`rounded px-2.5 py-1 font-medium transition-colors ${
                  daysBack === d ? 'bg-violet-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {d === 365 ? '1 Jahr' : d === 180 ? '6 Mo' : `${d} Tage`}
              </a>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0b0b10]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-zinc-400">
                <th className="p-3.5 font-semibold">Datum (UTC)</th>
                <th className="p-3.5 font-semibold">GitHub-Zählerdifferenz (Neu)</th>
                <th className="p-3.5 font-semibold">Website-Download-Aufrufe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {data.dailyHistory.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-zinc-500">
                    Noch keine Verlaufsdaten vorhanden.
                  </td>
                </tr>
              ) : (
                data.dailyHistory.map((row) => (
                  <tr key={row.date} className="hover:bg-white/[0.02]">
                    <td className="p-3.5 font-mono text-zinc-300">{row.date}</td>
                    <td className="p-3.5 font-mono font-semibold text-white">
                      +{row.gitHubDifference.toLocaleString('de-DE')}
                    </td>
                    <td className="p-3.5 font-mono font-semibold text-violet-300">
                      {row.websiteDownloads.toLocaleString('de-DE')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 3. Versionen und Dateien */}
      <section aria-labelledby="assets-heading" className="space-y-4">
        <div>
          <h2 id="assets-heading" className="text-lg font-bold text-white">
            Versionen und Dateien
          </h2>
          <p className="text-xs text-zinc-400">
            Aufgeschlüsselte Downloadzahlen je Release-Asset.
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0b0b10]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-zinc-400">
                <th className="p-3.5 font-semibold">Release</th>
                <th className="p-3.5 font-semibold">Kanal</th>
                <th className="p-3.5 font-semibold">Dateiname</th>
                <th className="p-3.5 font-semibold">Plattform</th>
                <th className="p-3.5 font-semibold">Format</th>
                <th className="p-3.5 font-semibold">Größe</th>
                <th className="p-3.5 font-semibold">GitHub Gesamt</th>
                <th className="p-3.5 font-semibold">Website Aufrufe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {data.assets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-zinc-500">
                    Noch keine Release-Assets synchronisiert. Führe oben eine Synchronisierung durch.
                  </td>
                </tr>
              ) : (
                data.assets.map((asset) => (
                  <tr key={asset.id} className="hover:bg-white/[0.02]">
                    <td className="p-3.5 font-mono font-medium text-white">{asset.releaseTag}</td>
                    <td className="p-3.5">
                      <Badge
                        tone={
                          asset.channel === 'stable'
                            ? 'success'
                            : asset.channel === 'rc'
                            ? 'beta'
                            : asset.channel === 'beta'
                            ? 'warning'
                            : 'danger'
                        }
                      >
                        {asset.channel === 'rc' ? 'RC' : asset.channel}
                      </Badge>
                    </td>
                    <td className="max-w-[200px] truncate p-3.5 font-mono text-zinc-300" title={asset.fileName}>
                      {asset.fileName}
                    </td>
                    <td className="p-3.5 text-zinc-400">{asset.platform ?? 'Unbekannt'}</td>
                    <td className="p-3.5 text-zinc-400">{asset.format ?? '–'}</td>
                    <td className="p-3.5 font-mono text-zinc-400">{formatFileSize(asset.size)}</td>
                    <td className="p-3.5 font-mono font-semibold text-white">
                      {asset.gitHubDownloads.toLocaleString('de-DE')}
                    </td>
                    <td className="p-3.5 font-mono font-semibold text-violet-300">
                      {asset.websiteDownloads.toLocaleString('de-DE')}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Länderstatistik */}
      <section aria-labelledby="countries-heading" className="space-y-4">
        <div>
          <h2 id="countries-heading" className="text-lg font-bold text-white">
            Länderstatistik (Website-Aufrufe)
          </h2>
          <p className="text-xs text-zinc-400">
            Ungefähre geografische Herkunft der Website-Download-Aufrufe (aggregiert nach ISO-Ländercode).
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4 text-xs text-zinc-400 leading-relaxed space-y-2">
          <p className="flex items-start gap-2">
            <ShieldIcon className="h-4 w-4 shrink-0 text-violet-400 mt-0.5" />
            <span>
              <strong>Datenschutz- und Genauigkeitshinweis:</strong> GitHub stellt für Release-Downloads
              grundsätzlich keine Herkunftsländer bereit. Die hier dargestellten Zahlen beziehen sich
              ausschließlich auf Aufrufe über die WebRadio-Website. Es werden keine IP-Adressen gespeichert;
              die Zuordnung erfolgt direkt beim Request über vertrauenswürdige Hoster-Header. Durch VPNs,
              Proxys und Mobilfunknetze stellt der Ländercode keine exakte Ortsbestimmung dar.
            </span>
          </p>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0b0b10]">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-zinc-400">
                <th className="p-3.5 font-semibold">Ländercode</th>
                <th className="p-3.5 font-semibold">Anzahl Aufrufe</th>
                <th className="p-3.5 font-semibold">Anteil</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {data.countries.length === 0 ? (
                <tr>
                  <td colSpan={3} className="p-6 text-center text-zinc-500">
                    Bisher keine Website-Downloads mit Länderinformationen erfasst.
                  </td>
                </tr>
              ) : (
                data.countries.map((c) => (
                  <tr key={c.countryCode} className="hover:bg-white/[0.02]">
                    <td className="p-3.5 font-mono font-medium text-white">
                      {c.countryCode === 'XX' ? 'XX (Unbekannt)' : c.countryCode}
                    </td>
                    <td className="p-3.5 font-mono text-zinc-200">{c.count.toLocaleString('de-DE')}</td>
                    <td className="p-3.5 font-mono text-violet-300">{c.percentage}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </Container>
  );
}
