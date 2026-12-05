import { useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import { BarChart3, ExternalLink, MapPin } from 'lucide-react';
import { CATEGORY_LABELS, PRIORITY_LABELS, STATUS_LABELS } from '../shared/i18n.ts';
import type {
  IssueCategory,
  PriorityLevel,
  SessionReportEntry,
} from '../shared/types.ts';

interface MyInsightsSectionProps {
  isSignedIn: boolean;
  cloudReports: SessionReportEntry[];
  mapsQuotaExceeded: boolean;
  onOpenReport: (entry: SessionReportEntry) => void;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const DEFAULT_CENTER = { lat: 18.5204, lng: 73.8567 };

const PRIORITY_ORDER: PriorityLevel[] = ['urgent', 'high', 'medium', 'low'];

const LOCAL_STATUS_META: Array<{
  key: SessionReportEntry['localStatus'];
  label: string;
}> = [
  { key: 'draft', label: 'Draft' },
  { key: 'reviewed', label: 'Reviewed' },
  { key: 'shared', label: 'Shared by me' },
  { key: 'resolved_by_user', label: 'Resolved (user noted)' },
];

function getHighestPriority(entry: SessionReportEntry): PriorityLevel | null {
  if (entry.report.issues.length === 0) return null;
  for (const level of PRIORITY_ORDER) {
    if (entry.report.issues.some((i) => i.priority === level)) return level;
  }
  return 'low';
}

function getPinStyle(priority: PriorityLevel | null): {
  background: string;
  borderColor: string;
  glyphColor: string;
} {
  switch (priority) {
    case 'urgent':
      return { background: '#b91c1c', borderColor: '#7f1d1d', glyphColor: '#ffffff' };
    case 'high':
      return { background: '#d97706', borderColor: '#92400e', glyphColor: '#ffffff' };
    case 'medium':
      return { background: '#1e40af', borderColor: '#1e3a8a', glyphColor: '#ffffff' };
    default:
      return { background: '#475569', borderColor: '#1e293b', glyphColor: '#ffffff' };
  }
}

function FitBoundsController({
  coordsKey,
  points,
}: {
  coordsKey: string;
  points: Array<{ lat: number; lng: number }>;
}) {
  const map = useMap();

  useEffect(() => {
    if (!map || points.length === 0) return;
    if (points.length === 1) {
      map.setCenter(points[0]);
      map.setZoom(15);
      return;
    }
    let north = -90;
    let south = 90;
    let east = -180;
    let west = 180;
    for (const pt of points) {
      if (pt.lat > north) north = pt.lat;
      if (pt.lat < south) south = pt.lat;
      if (pt.lng > east) east = pt.lng;
      if (pt.lng < west) west = pt.lng;
    }
    map.fitBounds({ north, south, east, west }, 48);
    // Only react when the serialized primitive coordinate key changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, coordsKey]);

  return null;
}

function ReportMapMarker({
  entry,
  isOpen,
  onSelect,
  onClose,
  onOpenReport,
}: {
  entry: SessionReportEntry;
  isOpen: boolean;
  onSelect: () => void;
  onClose: () => void;
  onOpenReport: (entry: SessionReportEntry) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  if (!entry.coordinates) return null;

  const highestPriority = getHighestPriority(entry);
  const pinColors = getPinStyle(highestPriority);
  const title = entry.report.issues[0]?.title || STATUS_LABELS[entry.report.status].heading;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: entry.coordinates.lat, lng: entry.coordinates.lng }}
        title={title}
        onClick={onSelect}
      >
        <Pin
          background={pinColors.background}
          borderColor={pinColors.borderColor}
          glyphColor={pinColors.glyphColor}
        />
      </AdvancedMarker>

      {isOpen && marker ? (
        <InfoWindow anchor={marker} maxWidth={260} onCloseClick={onClose}>
          <div className="space-y-1.5 text-slate-900 p-0.5">
            <p className="text-xs font-semibold leading-snug">{title}</p>
            <p className="text-[11px] text-slate-600">
              {entry.locality || `${entry.coordinates.lat.toFixed(4)}, ${entry.coordinates.lng.toFixed(4)}`}
            </p>
            <p className="text-[11px] text-slate-500">
              Status: {entry.localStatus.replace(/_/g, ' ')}
              {highestPriority ? ` · ${PRIORITY_LABELS[highestPriority].label}` : ''}
            </p>
            <button
              type="button"
              onClick={() => onOpenReport(entry)}
              className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-blue-800 hover:text-blue-950"
            >
              <span>Open report</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </InfoWindow>
      ) : null}
    </>
  );
}

export function MyInsightsSection({
  isSignedIn,
  cloudReports,
  mapsQuotaExceeded,
  onOpenReport,
}: MyInsightsSectionProps) {
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);

  const insights = useMemo(() => {
    const categoryCounts: Partial<Record<IssueCategory, number>> = {};
    const priorityCounts: Record<PriorityLevel, number> = {
      urgent: 0,
      high: 0,
      medium: 0,
      low: 0,
    };
    const statusCounts: Record<SessionReportEntry['localStatus'], number> = {
      draft: 0,
      reviewed: 0,
      shared: 0,
      resolved_by_user: 0,
    };

    let totalIssues = 0;

    for (const reportEntry of cloudReports) {
      statusCounts[reportEntry.localStatus] = (statusCounts[reportEntry.localStatus] || 0) + 1;
      for (const issue of reportEntry.report.issues) {
        totalIssues += 1;
        categoryCounts[issue.category] = (categoryCounts[issue.category] || 0) + 1;
        priorityCounts[issue.priority] = (priorityCounts[issue.priority] || 0) + 1;
      }
    }

    const sortedCategories = (Object.entries(categoryCounts) as Array<[IssueCategory, number]>)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1]);

    const reportsWithCoords = cloudReports.filter((r) => Boolean(r.coordinates));
    const reportsWithLocalityOrCoords = cloudReports.filter(
      (r) => Boolean(r.coordinates) || Boolean(r.locality.trim()),
    );

    return {
      totalReports: cloudReports.length,
      totalIssues,
      sortedCategories,
      priorityCounts,
      statusCounts,
      reportsWithCoords,
      reportsWithLocalityOrCoords,
    };
  }, [cloudReports]);

  const mapPoints = useMemo(
    () =>
      insights.reportsWithCoords.map((r) => ({
        lat: r.coordinates!.lat,
        lng: r.coordinates!.lng,
      })),
    [insights.reportsWithCoords],
  );

  const coordsKey = useMemo(
    () => mapPoints.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|'),
    [mapPoints],
  );

  const canRenderInteractiveMap =
    Boolean(MAPS_API_KEY) && !mapsQuotaExceeded && insights.reportsWithCoords.length > 0;

  return (
    <section
      aria-labelledby="my-insights-heading"
      className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
        <div className="flex items-start gap-3">
          <BarChart3 className="w-5 h-5 text-blue-800 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <h2
              id="my-insights-heading"
              className="font-display text-lg font-semibold text-slate-900"
            >
              My Insights
            </h2>
            <p className="text-xs text-slate-500">
              Actual counts computed strictly from your own saved cloud reports. No synthetic or
              community-wide estimates are shown.
            </p>
          </div>
        </div>
      </div>

      {!isSignedIn ? (
        <p className="text-sm text-slate-600 leading-relaxed">
          Sign in with Google and save reviewed reports to view personal counts by issue category,
          priority, local status, and an optional map of reports with opt-in coordinates.
        </p>
      ) : insights.totalReports === 0 ? (
        <p className="text-sm text-slate-600 leading-relaxed">
          Save at least one reviewed report to compute your personal category, priority, and status
          counts here.
        </p>
      ) : (
        <>
          {/* Summary Totals (Tabular Numerals) */}
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3.5">
              <dt className="text-xs text-slate-500">Saved reports</dt>
              <dd className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {insights.totalReports}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3.5">
              <dt className="text-xs text-slate-500">Documented issues</dt>
              <dd className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {insights.totalIssues}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3.5">
              <dt className="text-xs text-slate-500">With opt-in coordinates</dt>
              <dd className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {insights.reportsWithCoords.length}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3.5">
              <dt className="text-xs text-slate-500">Resolved (user noted)</dt>
              <dd className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {insights.statusCounts.resolved_by_user}
              </dd>
            </div>
          </dl>

          {/* Breakdown Grid: Category, Priority, Local Status */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 pt-2 border-t border-slate-100">
            {/* By Category */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-900">
                Issues by category ({insights.totalIssues})
              </h3>
              {insights.sortedCategories.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No documented issues across saved reports yet.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {insights.sortedCategories.map(([cat, count]) => {
                    const pct = Math.max(8, Math.round((count / Math.max(1, insights.totalIssues)) * 100));
                    return (
                      <li key={cat} className="space-y-1">
                        <div className="flex items-baseline justify-between gap-2 text-xs">
                          <span className="text-slate-700 truncate">{CATEGORY_LABELS[cat]}</span>
                          <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                            {count}
                          </span>
                        </div>
                        <div aria-hidden="true" className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-blue-800 rounded-full"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* By Priority */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-900">
                Issues by priority ({insights.totalIssues})
              </h3>
              <ul className="space-y-2.5">
                {PRIORITY_ORDER.map((level) => {
                  const count = insights.priorityCounts[level];
                  const pct =
                    insights.totalIssues > 0
                      ? Math.round((count / insights.totalIssues) * 100)
                      : 0;
                  const barTone =
                    level === 'urgent'
                      ? 'bg-red-700'
                      : level === 'high'
                        ? 'bg-amber-600'
                        : level === 'medium'
                          ? 'bg-blue-700'
                          : 'bg-slate-500';
                  return (
                    <li key={level} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-slate-700">{PRIORITY_LABELS[level].label}</span>
                        <span className="font-semibold text-slate-900 tabular-nums">{count}</span>
                      </div>
                      <div aria-hidden="true" className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${barTone}`}
                          style={{ width: `${count > 0 ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* By Local Tracking Status */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-900">
                Reports by local status ({insights.totalReports})
              </h3>
              <ul className="space-y-2.5">
                {LOCAL_STATUS_META.map(({ key, label }) => {
                  const count = insights.statusCounts[key];
                  const pct = Math.round((count / Math.max(1, insights.totalReports)) * 100);
                  return (
                    <li key={key} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="text-slate-700">{label}</span>
                        <span className="font-semibold text-slate-900 tabular-nums">{count}</span>
                      </div>
                      <div aria-hidden="true" className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full bg-emerald-700 rounded-full"
                          style={{ width: `${count > 0 ? Math.max(8, pct) : 0}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          {/* Optional Opt-In Location Map & Locality Directory */}
          <div className="pt-5 border-t border-slate-200 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-800 shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-slate-900">
                  Saved report locations (opt-in only)
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Only reports where you explicitly attached coordinates are plotted on the map.
              </p>
            </div>

            {canRenderInteractiveMap ? (
              <div className="space-y-2">
                <div className="h-[340px] sm:h-[380px] w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                  <APIProvider
                    apiKey={MAPS_API_KEY}
                    libraries={['marker']}
                    language="en"
                    region="IN"
                  >
                    <GoogleMap
                      mapId="DEMO_MAP_ID"
                      defaultCenter={mapPoints[0] ?? DEFAULT_CENTER}
                      defaultZoom={13}
                      gestureHandling="greedy"
                      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                      onClick={() => setSelectedMarkerId(null)}
                    >
                      <FitBoundsController coordsKey={coordsKey} points={mapPoints} />
                      {insights.reportsWithCoords.map((entry) => (
                        <ReportMapMarker
                          key={entry.id}
                          entry={entry}
                          isOpen={selectedMarkerId === entry.id}
                          onSelect={() => setSelectedMarkerId(entry.id)}
                          onClose={() => setSelectedMarkerId(null)}
                          onOpenReport={onOpenReport}
                        />
                      ))}
                    </GoogleMap>
                  </APIProvider>
                </div>
                <p className="text-[11px] text-slate-500">
                  Map rendered via Google Maps Platform using your private opt-in report
                  coordinates. Click any pin to view report details.
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-600">
                {insights.reportsWithCoords.length === 0
                  ? 'None of your saved reports currently include opt-in GPS coordinates. Locality text entries appear below.'
                  : mapsQuotaExceeded
                    ? 'Interactive map is temporarily unavailable due to Google Maps quota limits. Your saved localities and coordinates remain listed below.'
                    : 'Google Maps key is not configured for this environment; showing saved locality text and coordinates below.'}
              </div>
            )}

            {/* Always-available Locality & Coordinate Text Fallback / Directory */}
            {insights.reportsWithLocalityOrCoords.length > 0 ? (
              <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white">
                {insights.reportsWithLocalityOrCoords.map((entry) => {
                  const title =
                    entry.report.issues[0]?.title || STATUS_LABELS[entry.report.status].heading;
                  return (
                    <li
                      key={entry.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-medium text-slate-900 truncate">{title}</p>
                        <p className="text-slate-500 tabular-nums">
                          {entry.locality ? entry.locality : 'No manual locality label'}
                          {entry.coordinates
                            ? ` · ${entry.coordinates.lat.toFixed(5)}, ${entry.coordinates.lng.toFixed(5)}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenReport(entry)}
                        className="text-xs font-semibold text-blue-800 hover:text-blue-950 inline-flex items-center gap-1 self-start sm:self-auto shrink-0"
                      >
                        <span>Open</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
