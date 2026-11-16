import { JourneyCounterGauge } from './JourneyCounterGauge';
import { DRIVE_PAGE_URL } from '@/lib/embedConfig';
import { JOURNEY_GAUGE_DURATION_MS } from '@/lib/experienceAnimationTiming';
import type { WrappedReport } from '@/types/wrappedReport';

const CONTACTS_SPEEDO_MAX = 120;

function resolveReportHref(explicit?: string): string {
  if (explicit) return explicit;
  if (typeof window === 'undefined') return DRIVE_PAGE_URL;
  const fromQuery = new URLSearchParams(window.location.search).get('reportHref');
  return fromQuery || DRIVE_PAGE_URL;
}

type ProfileEngagementDashboardProps = {
  report: WrappedReport;
  /** Where “View Your Report” goes; defaults to `?reportHref=` or the live Drive page. */
  reportHref?: string;
};

/**
 * Profile-page Engagement Report preview: full-circle contacts speedometer with a
 * square digital odometer underneath.
 */
export function ProfileEngagementDashboard({
  report,
  reportHref,
}: ProfileEngagementDashboardProps) {
  const ctaHref = resolveReportHref(reportHref);
  const contacts = report.journey.activeContacts;

  return (
    <div className="profile-engagement-dashboard">
      <div className="profile-engagement-dashboard__gauge-col">
        <p className="profile-engagement-dashboard__eyebrow">Active Contacts</p>
        <JourneyCounterGauge
          target={contacts}
          label="contacts"
          maxValue={CONTACTS_SPEEDO_MAX}
          readoutMode="below"
          variant="speedometer"
          fullCircle
          duration={JOURNEY_GAUGE_DURATION_MS}
          animationKey="profile-contacts"
          className="profile-engagement-dashboard__gauge"
          shellMaxWidth="min(100%, 15rem)"
          circleSize="min(100%, 15rem)"
        />
        <a className="profile-engagement-dashboard__cta" href={ctaHref}>
          View Your Report
        </a>
      </div>
    </div>
  );
}
