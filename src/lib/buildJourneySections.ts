import type { WrappedReport } from '@/types/wrappedReport';
import { resolveCommunityLogos } from '@/lib/communityLogos';
import { EXTERNAL_CTA_LINKS } from '@/lib/externalCtaLinks';
import { getAttendanceAsideMessage, getWebinarMessageBody } from '@/lib/contentVariants';
import { resolveMembershipTenureDisplay } from '@/lib/membershipTenure';
import type { JourneyLayout } from '@/lib/embedConfig';

type JourneyCta = { label: string; href: string };

export type JourneyCounterSection = {
  type: 'counter';
  subtitle: string;
  target: number;
  label: string;
  labelLines?: string[];
  gaugeVariant?: 'speedometer' | 'fuel' | 'battery' | 'community-logo';
  communities?: string[];
  footerMessage?: string;
  footerButton?: JourneyCta;
};

export type JourneyCombinedItem = Omit<JourneyCounterSection, 'type'> & {
  id: 'tenure' | 'contacts' | 'community' | 'committee';
};

/** All four journey counters on one slide (`?journeyLayout=combined`). */
export type JourneyCombinedSection = {
  type: 'combined';
  subtitle: string;
  defaultMessage: string;
  primaryButton: JourneyCta;
  items: JourneyCombinedItem[];
};

export type JourneySection =
  | JourneyCounterSection
  | JourneyCombinedSection
  | {
      type: 'nav';
      navMessage: string;
      navButton?: JourneyCta;
      webinarsMessage: string;
      webinarsButton: JourneyCta;
      /** Events, webinars, and AAPEX on one map screen instead of the phased sequence. */
      unified?: boolean;
    };

const COMBINED_ITEM_IDS: JourneyCombinedItem['id'][] = [
  'tenure',
  'contacts',
  'community',
  'committee',
];

/** The combined slide already has a general "invite users" CTA, so contacts gets a different follow-up. */
const COMBINED_SECONDARY_CTAS: Partial<Record<JourneyCombinedItem['id'], JourneyCta>> = {
  tenure: { label: 'explore member benefits', href: EXTERNAL_CTA_LINKS.exploreMembershipBenefits },
  contacts: { label: 'explore academy courses', href: EXTERNAL_CTA_LINKS.exploreAcademyCourses },
};

export function buildJourneySections(
  report: WrappedReport,
  layout: JourneyLayout = 'classic',
): JourneySection[] {
  const sections = buildClassicJourneySections(report);
  if (layout !== 'combined') return sections;

  const counters = sections.filter(
    (section): section is JourneyCounterSection => section.type === 'counter',
  );
  const rest = sections.filter((section) => section.type !== 'counter');

  return [
    {
      type: 'combined',
      subtitle: 'Your Journey',
      defaultMessage:
        "Here's your team's journey at a glance. Hover or tap a gauge to see what it means and where to go next.",
      primaryButton: {
        label: 'invite users',
        href: EXTERNAL_CTA_LINKS.signUpTeamMembers,
      },
      items: counters.map(({ type: _type, ...counter }, idx) => {
        const id = COMBINED_ITEM_IDS[idx];
        return {
          ...counter,
          id,
          footerButton: COMBINED_SECONDARY_CTAS[id] ?? counter.footerButton,
        };
      }),
    },
    ...rest.map((section) => (section.type === 'nav' ? { ...section, unified: true } : section)),
  ];
}

function buildClassicJourneySections(report: WrappedReport): JourneySection[] {
  const { journey } = report;
  const tenure = resolveMembershipTenureDisplay(journey);
  const tenureYears = tenure.unit === 'years' ? tenure.value : 0;

  return [
    {
      type: 'counter',
      subtitle: 'Membership Tenure',
      target: tenure.value,
      label: tenure.label,
      footerMessage: getTenureFooterMessage(tenureYears),
    },
    {
      type: 'counter',
      subtitle: 'Active Contacts',
      target: journey.activeContacts,
      label: 'contacts',
      gaugeVariant: 'fuel',
      footerMessage: getActiveContactsFooterMessage(journey.activeContacts),
      footerButton: {
        label: 'sign up team members',
        href: EXTERNAL_CTA_LINKS.signUpTeamMembers,
      },
    },
    {
      type: 'counter',
      subtitle: 'Community Participation',
      target: journey.communityMembers,
      label: 'community members',
      gaugeVariant: 'community-logo',
      communities: journey.communities,
      footerMessage: getCommunityFooterMessage(journey.communities),
      footerButton: {
        label: 'explore all communities',
        href: EXTERNAL_CTA_LINKS.exploreAllCommunities,
      },
    },
    {
      type: 'counter',
      subtitle: 'Committee Leadership',
      target: journey.committeeMembers,
      label: 'leaders',
      gaugeVariant: 'battery',
      footerMessage: getCommitteeFooterMessage(journey.committeeMembers),
      footerButton: {
        label: 'explore all committees',
        href: EXTERNAL_CTA_LINKS.exploreAllCommittees,
      },
    },
    {
      type: 'nav',
      navMessage: getNavSectionMessage(report),
      navButton: {
        label: 'see upcoming events',
        href: EXTERNAL_CTA_LINKS.exploreUpcomingEvents,
      },
      webinarsMessage: getWebinarSectionMessage(report.events.webinarCount),
      webinarsButton: {
        label: 'browse webinar library',
        href: EXTERNAL_CTA_LINKS.browseWebinarLibrary,
      },
    },
  ];
}

function getTenureFooterMessage(years: number): string {
  if (years >= 25) {
    return "Thank you for your longstanding support! You're continuing a legacy of industry participation.";
  }
  if (years >= 5) {
    return "Thank you for your continued support — you're building a strong track record in our industry.";
  }
  return 'Welcome to the Auto Care community — your journey is just getting started.';
}

function getActiveContactsFooterMessage(contacts: number): string {
  if (contacts > 50) {
    return "Your organization is killing it! Don't forget you've got unlimited seats available in your membership.";
  }
  if (contacts >= 25) {
    return "Excellent work! Don't forget you've got unlimited seats available in your membership.";
  }
  if (contacts >= 5) {
    return "Great job! Don't forget you've got unlimited seats available in your membership.";
  }
  return 'Many more of your employees are able to take advantage of their membership benefits - they just need to create a free account.';
}

function getCommunityFooterMessage(communities: string[] | undefined): string {
  const communityCount = resolveCommunityLogos(communities).length;

  if (communityCount >= 2) {
    return "WOW! You're one of our most active participants in Auto Care communities, driving our industry forward.";
  }

  return 'Explore more of our communities and get involved to address segment-specific challenges while driving industry leadership!';
}

function getCommitteeFooterMessage(members: number): string {
  if (members > 0) {
    return 'Thank you for helping shape the future of our industry through committee participation.';
  }
  return 'Do you want to influence the future of our industry, solve challenges and capitalize on opportunities?';
}

function getNavSectionMessage(report: WrappedReport): string {
  return getAttendanceAsideMessage(
    report.events.attendancePct,
    report.events.inPersonAttended,
  );
}

function getWebinarSectionMessage(hours: number): string {
  return getWebinarMessageBody(hours);
}

export function buildDiagnosticsCounterStats(report: WrappedReport) {
  const { journey } = report;
  const tenure = resolveMembershipTenureDisplay(journey);
  return [
    {
      target: tenure.value,
      label: tenure.label,
      animationKey: 'diag-years',
      delay: 0,
      gaugeVariant: 'speedometer' as const,
    },
    {
      target: journey.activeContacts,
      label: 'contacts',
      animationKey: 'diag-contacts',
      delay: 200,
      gaugeVariant: 'fuel' as const,
    },
    {
      target: journey.communityMembers,
      label: 'community members',
      animationKey: 'diag-community',
      delay: 400,
      gaugeVariant: 'community-logo' as const,
    },
    {
      target: journey.committeeMembers,
      label: 'leaders',
      animationKey: 'diag-committee',
      delay: 600,
      gaugeVariant: 'battery' as const,
    },
  ];
}
