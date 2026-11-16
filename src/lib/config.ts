import { DRIVE_PAGE_URL, getEmbedConfig } from '@/lib/embedConfig';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? '';
/** my.autocare.org account login (re:Members / Impexium). */
const ssoLoginUrl =
  import.meta.env.VITE_SSO_LOGIN_URL ?? 'https://my.autocare.org/account/login.aspx';
/**
 * Where my.autocare.org should send the user after a successful login (`returnUrl`).
 * Example live URL:
 * /account/login.aspx?returnUrl=https%3a%2f%2fmy.autocare.org%2fdrive&reload=timezone
 */
const ssoReturnUrl =
  import.meta.env.VITE_SSO_RETURN_URL?.trim() ||
  import.meta.env.VITE_SSO_REDIRECT_URI?.trim() ||
  DRIVE_PAGE_URL;
const useMockAuth = import.meta.env.VITE_USE_MOCK_AUTH === 'true';
const devRecordNumber = import.meta.env.VITE_DEV_RECORD_NUMBER?.trim() || null;
const mockScenario =
  (import.meta.env.VITE_MOCK_REPORT_SCENARIO as 'default' | 'zero-events' | 'high-engagement') ??
  'default';

function readEmbed() {
  return typeof window !== 'undefined'
    ? getEmbedConfig()
    : {
        isEmbedded: false,
        recordNumber: null,
        recordNumbers: [] as string[],
        isImpersonating: false,
        section: null as ReturnType<typeof getEmbedConfig>['section'],
        sectionOnly: false,
        journeyLayout: 'classic' as const,
        preview: null as ReturnType<typeof getEmbedConfig>['preview'],
      };
}

/**
 * App config. URL-dependent embed fields are getters so they always reflect the
 * current query string (important for Vite HMR and same-tab URL changes).
 */
export const appConfig = {
  apiBaseUrl,
  ssoLoginUrl,
  ssoReturnUrl,
  useMockAuth,
  devRecordNumber,
  mockScenario,
  get embedMode() {
    return readEmbed().isEmbedded;
  },
  get embedRecordNumber() {
    return readEmbed().recordNumber;
  },
  get embedRecordNumbers() {
    return readEmbed().recordNumbers;
  },
  /** Skip usage analytics when re:Members admin is impersonating a member. */
  get isImpersonating() {
    return readEmbed().isImpersonating;
  },
  /** Footer checkpoint for Netlify section-only embeds (`?section=`). */
  get embedSection() {
    return readEmbed().section;
  },
  /** When true, jump into `embedSection` and block leaving that checkpoint. */
  get sectionOnly() {
    return readEmbed().sectionOnly;
  },
  reportEndpoint: `${apiBaseUrl}/api/wrapped/report`,
  healthEndpoint: `${apiBaseUrl}/api/wrapped/health`,
  feedbackEndpoint: `${apiBaseUrl}/api/wrapped/feedback`,
  reportingFeedbackEndpoint: `${apiBaseUrl}/api/wrapped/reporting/feedback`,
  reportingReportsEndpoint: `${apiBaseUrl}/api/wrapped/reporting/reports`,
  companyReportEndpoint: `${apiBaseUrl}/api/wrapped/company-report`,
  analyticsEndpoint: `${apiBaseUrl}/api/wrapped/analytics`,
};

/**
 * Build the my.autocare.org login URL so members return to Drive after signing in:
 * https://my.autocare.org/account/login.aspx?returnUrl=…&reload=timezone
 */
export function buildSsoLoginRedirect(returnUrl = ssoReturnUrl): string {
  const url = new URL(ssoLoginUrl);
  url.searchParams.set('returnUrl', returnUrl);
  url.searchParams.set('reload', 'timezone');
  return url.toString();
}
