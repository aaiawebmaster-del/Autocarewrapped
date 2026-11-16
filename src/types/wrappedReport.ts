/** Stable JSON contract between Snowflake API and the Wrapped SPA. */
export type WrappedReport = {
  reportYear: number;
  company: {
    id: string;
    name: string;
    /** re:Members / CRM record number — the {{RelatedOrganizationRecordNumber}} shown on /engagement. */
    recordNumber?: number;
    /** Retailers omit DemandIndex from Kick the Tires and Full Diagnostics. */
    marketSegment?: 'retailer';
    /** Demand Index Data Contributor — Kick the Tires shows a thank-you instead of the group count. */
    dataContributor?: boolean;
  };
  journey: {
    /**
     * Membership start date (`YYYY-MM-DD` or `M/D/YYYY`).
     * When set, tenure years are calculated from this date at load time.
     */
    membershipSince?: string;
    /** Years as a member. Derived from `membershipSince` when that field is present. */
    membershipTenureYears: number;
    /**
     * Completed months as a member (0–11) for companies with less than a year of tenure.
     * Derived from `membershipSince` when present; omitted once tenure reaches one year.
     * The tenure counter shows months instead of years when this applies.
     */
    membershipTenureMonths?: number;
    activeContacts: number;
    communityMembers: number;
    /** Community names the organization participates in (e.g. AWDA). */
    communities: string[];
    committeeMembers: number;
  };
  events: {
    inPersonAttended: number;
    inPersonTotal: number;
    attendancePct: number;
    /** Total webinars attended; UI may label this as hours. */
    webinarCount: number;
    /** Listed as an AAPEX exhibitor (retained for reporting / future copy variants). */
    aapexExhibitor?: boolean;
    /** Retained for reporting; AAPEX journey now shows a single Next Stop slide for everyone. */
    aapexAttended?: boolean;
  };
  products: {
    trendLensUsers: number;
    trendLensContactPct: number;
    demandIndexGroups: number;
    demandIndexGroupsTotal: number;
    academyUsers: number;
    academyCoursesCompleted: number;
  };
  /**
   * Separate data source at launch — hardcoded per company until Factbook API exists.
   * Snowflake metrics live under `products`; Factbook does not.
   */
  factbook: {
    users: number;
    contactPct: number;
  };
  standards?: {
    subscribedCount: number;
    subscribedProducts: string[];
    /** Optional 0–100 for gauge UI; API may compute from subscribedCount / catalog total. */
    subscribedPct?: number;
  };
};

export type EventsMetrics = WrappedReport['events'];

export type WrappedReportScenario = 'default' | 'zero-events' | 'high-engagement';
