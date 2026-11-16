/** Resolve company record number from embed URL or my.autocare.org page path. */
export type EmbedSection = 'journey' | 'hood' | 'tires' | 'diagnostics';

/** `classic` = four click-through journey counters; `combined` = all four on one slide (mockup). */
export type JourneyLayout = 'classic' | 'combined';

/** Standalone preview surfaces (profile mockup embeds). */
export type EmbedPreview = 'engagementDashboard' | null;

export type EmbedConfig = {
  isEmbedded: boolean;
  /** First candidate record number, kept for backwards compatibility. */
  recordNumber: string | null;
  /**
   * All candidate record numbers, in priority order. The Query Content component can
   * return multiple related organizations; only some have a Wrapped report, so the app
   * tries each in turn.
   */
  recordNumbers: string[];
  /**
   * True when the parent my.autocare.org page is in re:Members admin impersonation mode.
   * Usage analytics must not be recorded for these sessions.
   */
  isImpersonating: boolean;
  /**
   * When set, the Netlify app jumps straight into this footer checkpoint and stays there
   * (section-only embed). Null means the full multi-section experience.
   */
  section: EmbedSection | null;
  /** True when a valid `?section=` value is present. */
  sectionOnly: boolean;
  /** Journey counter layout from `?journeyLayout=`; defaults to `classic`. */
  journeyLayout: JourneyLayout;
  /** Optional chrome-free preview for mockups (`?preview=`). */
  preview: EmbedPreview;
};

function readSearchParams(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}

/** Extract the first 5-9 digit record number from an arbitrary string. */
function extractRecord(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.match(/\d{5,9}/);
  return match ? match[0] : null;
}

/** Normalize `?section=` aliases to a footer checkpoint id. */
export function normalizeEmbedSection(
  raw: string | null | undefined,
): EmbedSection | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  switch (value) {
    case 'journey':
      return 'journey';
    case 'hood':
    case 'standards':
    case 'under-the-hood':
      return 'hood';
    case 'tires':
    case 'kick-the-tires':
      return 'tires';
    case 'diagnostics':
    case 'report':
    case 'full-diagnostics':
      return 'diagnostics';
    default:
      return null;
  }
}

export function getRecordNumberFromPath(pathname = window.location.pathname): string | null {
  const engagementMatch = pathname.match(/\/engagement\/(\d+)\/?$/i);
  if (engagementMatch) return engagementMatch[1];

  return null;
}

export function getEmbedConfig(): EmbedConfig {
  const params = readSearchParams();

  const ordered: string[] = [];
  const push = (value: string | null | undefined) => {
    const record = extractRecord(value);
    if (record && !ordered.includes(record)) ordered.push(record);
  };

  // Comma-separated list from embed.js (may contain several related organizations).
  for (const part of (params.get('records') ?? '').split(',')) {
    push(part);
  }
  push(params.get('record'));
  push(params.get('company'));
  push(params.get('companyId'));
  if (typeof window !== 'undefined') push(getRecordNumberFromPath());

  const recordNumber = ordered[0] ?? null;
  const embedFlag = params.get('embed');
  const isEmbedded = embedFlag === '1' || embedFlag === 'true' || recordNumber !== null;
  const impersonatingFlag = params.get('impersonating');
  const isImpersonating = impersonatingFlag === '1' || impersonatingFlag === 'true';
  const section = normalizeEmbedSection(params.get('section'));
  const journeyLayout: JourneyLayout =
    params.get('journeyLayout')?.trim().toLowerCase() === 'combined' ? 'combined' : 'classic';
  const previewRaw = params.get('preview')?.trim().toLowerCase();
  const preview: EmbedPreview =
    previewRaw === 'engagementdashboard' ? 'engagementDashboard' : null;

  return {
    isEmbedded,
    recordNumber,
    recordNumbers: ordered,
    isImpersonating,
    section,
    sectionOnly: section !== null,
    journeyLayout,
    preview,
  };
}

export function staticReportUrl(recordNumber: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}/data/reports/${encodeURIComponent(recordNumber)}.json`;
}

const ENGAGEMENT_PAGE_ORIGIN = 'https://my.autocare.org';

/** Unified my.autocare.org page where colleagues view a company's Wrapped report. */
export const ENGAGEMENT_PAGE_PATH = '/engagement';

/** Live member Drive page (full Wrapped experience host). */
export const DRIVE_PAGE_PATH = '/drive';

/** Full Drive experience URL for section-embed exit CTAs (HubSpot / iframe safe). */
export const DRIVE_PAGE_URL = `${ENGAGEMENT_PAGE_ORIGIN}${DRIVE_PAGE_PATH}`;

/** Public my.autocare.org page where colleagues view a company's Wrapped report. */
export function companyReportPageUrl(recordNumber?: string | number | null): string {
  const record =
    recordNumber != null && String(recordNumber).trim() !== ''
      ? String(recordNumber).trim()
      : getEmbedConfig().recordNumber;

  if (record) {
    return `${ENGAGEMENT_PAGE_ORIGIN}${ENGAGEMENT_PAGE_PATH}?record=${encodeURIComponent(record)}`;
  }

  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.hash = '';
  return url.toString();
}

/** Same-origin full Wrapped experience (drops `section=` so embeds exit section-only mode). */
export function fullWrappedReportUrl(recordNumber?: string | number | null): string {
  const record =
    recordNumber != null && String(recordNumber).trim() !== ''
      ? String(recordNumber).trim()
      : getEmbedConfig().recordNumber;

  if (typeof window === 'undefined') {
    return record
      ? `/?record=${encodeURIComponent(record)}&embed=1`
      : '/?embed=1';
  }

  const url = new URL(window.location.href);
  url.searchParams.delete('section');
  if (record) {
    url.searchParams.set('record', record);
  }
  url.searchParams.set('embed', '1');
  url.hash = '';
  return `${url.pathname}${url.search}`;
}

export function buildShareMailtoUrl(reportPageUrl: string): string {
  const subject = 'Our Year with the Auto Care Association';
  const body = `View Your Year In Review for our company:\n\n${reportPageUrl}`;
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
