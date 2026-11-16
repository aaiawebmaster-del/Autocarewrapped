/**
 * Profile page mockup widgets: Complete Your Profile + tenure odometer heading.
 * Served by the Vite dev server only (mockups/ is not part of `vite build`).
 */
import { EXTERNAL_CTA_LINKS } from '/src/lib/externalCtaLinks.ts';
import accLogo from '/src/assets/acc-2c-tagline.svg?url';
import acpnLogo from '/src/assets/acpn-community-color.svg?url';
import awdaLogo from '/src/assets/awda-community-logo.svg?url';
import filterManufacturersLogo from '/src/assets/filter-manufacturers-community-logo.png?url';
import importVehicleLogo from '/src/assets/import-vehicle-community-logo.svg?url';
import pbesLogo from '/src/assets/pbes-community-logo.png?url';
import toolAndEquipmentLogo from '/src/assets/tool-and-equipment-community-logo.png?url';
import vehicleServiceExpertsLogo from '/src/assets/vehicle-service-experts-community-logo.png?url';
import womenInAutoCareLogo from '/src/assets/women-in-auto-care-community-logo.svg?url';
import yangLogo from '/src/assets/yang-community-logo.svg?url';
import factbookTile from '/src/assets/factbook-2027-tizra-tile-600x460.png?url';

const COMPANY_NAME = 'Demo Company';
const DRIVE_PREVIEW_URL = '/mockups/drive.html';
const STORAGE_KEY = 'acw-profile-mockup-v2';
/** Demo Company tenure — matches `src/lib/demoReport.ts` (member since 2012). */
const MEMBER_TENURE_YEARS = 14;
/** Five drums: years padded with leading zeros (e.g. 14 → 00014). */
const ODOMETER_DIGITS = 5;

/**
 * Which communities are company-level vs individual is a mockup assumption —
 * edit `scope` here to match the real membership rules.
 */
const COMMUNITIES = [
  { id: 'awda', name: 'AWDA Community', scope: 'company', logo: awdaLogo },
  { id: 'import-vehicle', name: 'Import Vehicle Community', scope: 'company', logo: importVehicleLogo },
  { id: 'filter-manufacturers', name: 'Filter Manufacturers Council', scope: 'company', logo: filterManufacturersLogo },
  { id: 'tool-and-equipment', name: 'Tool and Equipment Community', scope: 'company', logo: toolAndEquipmentLogo },
  { id: 'pbes', name: 'Paint, Body and Equipment Specialists', scope: 'company', logo: pbesLogo },
  { id: 'vehicle-service-experts', name: 'Vehicle Service Experts', scope: 'company', logo: vehicleServiceExpertsLogo },
  { id: 'women-in-auto-care', name: 'Women in Auto Care', scope: 'individual', logo: womenInAutoCareLogo },
  { id: 'yang', name: 'Young Auto Care Networking Group', scope: 'individual', logo: yangLogo },
  { id: 'acpn', name: 'Automotive Content Professionals Network', scope: 'individual', logo: acpnLogo },
  { id: 'acc', name: 'Automotive Communications Council', scope: 'individual', logo: accLogo },
];

/** Company-level communities Demo Company already belongs to (when the demo toggle is on). */
const COMPANY_MEMBER_COMMUNITY_IDS = ['awda'];

const STEP_IDS = ['invite', 'community', 'event', 'factbook', 'committee'];

const DEFAULT_STATE = {
  completed: { invite: false, community: false, event: true, factbook: true, committee: false },
  expanded: 'invite',
  invitesSent: [],
  joinedCommunities: [],
  committeeAppsOpen: false,
  companyHasCommunityMembership: true,
  controlsCollapsed: false,
};

function loadState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      ...structuredClone(DEFAULT_STATE),
      ...parsed,
      completed: { ...DEFAULT_STATE.completed, ...parsed.completed },
    };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

let state = loadState();

function setState(patch) {
  state = { ...state, ...patch };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* private mode — state just won't persist */
  }
  render();
}

function markComplete(stepId) {
  if (state.completed[stepId]) return;
  setState({ completed: { ...state.completed, [stepId]: true } });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Toast ──────────────────────────────────────────────────────────────────────
let toastTimer = null;
function showToast(message) {
  let toast = document.getElementById('acw-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'acw-toast';
    toast.className = 'acw-toast';
    toast.setAttribute('role', 'status');
    document.body.appendChild(toast);
  }
  toast.innerHTML = `<i class="fas fa-check-circle" aria-hidden="true"></i><span>${escapeHtml(message)}</span>`;
  toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 3200);
}

// ── Progress ring ──────────────────────────────────────────────────────────────
const RING_RADIUS = 52;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function renderRing(done, total) {
  const pct = Math.round((done / total) * 100);
  const offset = RING_CIRCUMFERENCE * (1 - done / total);
  return `
    <div class="acw-ring" role="img" aria-label="Profile ${pct}% complete, ${done} of ${total} actions done">
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle class="acw-ring__track" cx="60" cy="60" r="${RING_RADIUS}" />
        <circle class="acw-ring__value" cx="60" cy="60" r="${RING_RADIUS}"
          stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}"
          stroke-dashoffset="${offset.toFixed(2)}" />
      </svg>
      <div class="acw-ring__label">
        <span class="acw-ring__pct">${pct}%</span>
        <span class="acw-ring__count">${done} of ${total}</span>
      </div>
    </div>`;
}

// ── Step bodies ────────────────────────────────────────────────────────────────
function renderInviteBody() {
  const sent = state.invitesSent
    .map((email) => `<li><i class="fas fa-paper-plane" aria-hidden="true"></i>${escapeHtml(email)}</li>`)
    .join('');
  return `
    <p>Everyone at ${COMPANY_NAME} can use your Auto Care membership benefits. Invite a colleague to create a free member account.</p>
    <div class="acw-invite">
      <label class="sr-only" for="acw-invite-email">Colleague's work email</label>
      <input id="acw-invite-email" type="email" class="form-control" placeholder="colleague@democompany.com" autocomplete="off" />
      <button type="button" class="btn green" data-action="send-invite">Send invite</button>
    </div>
    <p class="acw-invite__error" hidden>Enter a valid email address.</p>
    ${sent ? `<ul class="acw-invite__sent">${sent}</ul>` : ''}
    <a class="acw-link" href="${EXTERNAL_CTA_LINKS.signUpTeamMembers}" target="_blank" rel="noopener noreferrer">
      Or share the member sign-up link <i class="fas fa-external-link-alt" aria-hidden="true"></i>
    </a>`;
}

function communityRow(community, { badge, ctaLabel, ctaAction, ctaHref, joined }) {
  const cta = joined
    ? `<span class="acw-chip acw-chip--done"><i class="fas fa-check" aria-hidden="true"></i>Joined</span>`
    : ctaAction
      ? `<button type="button" class="btn btn-xs blue" data-action="${ctaAction}" data-community="${community.id}">${ctaLabel}</button>`
      : `<a class="btn btn-xs default" href="${ctaHref}" target="_blank" rel="noopener noreferrer">${ctaLabel}</a>`;
  return `
    <li class="acw-community">
      <img class="acw-community__logo" src="${community.logo}" alt="" />
      <div class="acw-community__text">
        <span class="acw-community__name">${escapeHtml(community.name)}</span>
        ${badge ?? ''}
      </div>
      <div class="acw-community__cta">${cta}</div>
    </li>`;
}

function renderCommunityBody() {
  const communitiesHref = EXTERNAL_CTA_LINKS.exploreAllCommunities;
  const companyMemberIds = state.companyHasCommunityMembership ? COMPANY_MEMBER_COMMUNITY_IDS : [];
  const companyMember = COMMUNITIES.filter((c) => companyMemberIds.includes(c.id));
  const companyEligible = COMMUNITIES.filter(
    (c) => c.scope === 'company' && !companyMemberIds.includes(c.id),
  );
  const individual = COMMUNITIES.filter((c) => c.scope === 'individual');

  const memberBlock = companyMember.length
    ? `<h5 class="acw-subhead">Included with ${COMPANY_NAME}'s membership</h5>
       <ul class="acw-community-list">
         ${companyMember
           .map((c) =>
             communityRow(c, {
               badge: `<span class="acw-chip acw-chip--company"><i class="fas fa-building" aria-hidden="true"></i>Your company is a member</span>`,
               ctaLabel: 'Learn more',
               ctaHref: communitiesHref,
             }),
           )
           .join('')}
       </ul>`
    : '';

  return `
    <p>Connect with peers in your segment. Some communities are joined by your company; others are open to you as an individual.</p>
    ${memberBlock}
    <h5 class="acw-subhead">Join as an individual</h5>
    <ul class="acw-community-list">
      ${individual
        .map((c) =>
          communityRow(c, {
            ctaLabel: 'Join',
            ctaAction: 'join-community',
            joined: state.joinedCommunities.includes(c.id),
          }),
        )
        .join('')}
    </ul>
    <h5 class="acw-subhead">Your company is eligible</h5>
    <ul class="acw-community-list acw-community-list--compact">
      ${companyEligible
        .map((c) => communityRow(c, { ctaLabel: 'Learn how to join', ctaHref: communitiesHref }))
        .join('')}
    </ul>`;
}

function renderEventBody() {
  return `
    <p>Network with the industry at in-person events or learn on your schedule with on-demand webinars.</p>
    <a class="btn green" data-complete="event" href="${EXTERNAL_CTA_LINKS.exploreUpcomingEvents}" target="_blank" rel="noopener noreferrer">
      View events &amp; webinars <i class="fas fa-chevron-right" aria-hidden="true"></i>
    </a>`;
}

function renderFactbookBody() {
  return `
    <div class="acw-factbook">
      <img src="${factbookTile}" alt="2027 Auto Care Factbook cover" />
      <div>
        <p>The 2027 Auto Care Factbook &amp; Lang Annual: market size, trends, and forecasts for the auto care industry.</p>
        <a class="btn green" data-complete="factbook" href="${EXTERNAL_CTA_LINKS.factbook2027}" target="_blank" rel="noopener noreferrer">
          Read the Factbook <i class="fas fa-chevron-right" aria-hidden="true"></i>
        </a>
      </div>
    </div>`;
}

function renderCommitteeBody() {
  if (state.committeeAppsOpen) {
    return `
      <p><span class="acw-chip acw-chip--open"><i class="fas fa-door-open" aria-hidden="true"></i>Applications open</span></p>
      <p>Help shape the future of the industry. Applications for 2027 leadership committees are now being accepted.</p>
      <a class="btn green" data-complete="committee" href="${EXTERNAL_CTA_LINKS.exploreAllCommittees}" target="_blank" rel="noopener noreferrer">
        Apply now <i class="fas fa-chevron-right" aria-hidden="true"></i>
      </a>`;
  }
  return `
    <p><span class="acw-chip acw-chip--closed"><i class="fas fa-lock" aria-hidden="true"></i>Applications currently closed</span></p>
    <p>Explore committees now so you're ready when applications open for the next term.</p>
    <a class="btn default" href="${EXTERNAL_CTA_LINKS.exploreAllCommittees}" target="_blank" rel="noopener noreferrer">
      Browse leadership committees <i class="fas fa-chevron-right" aria-hidden="true"></i>
    </a>`;
}

const STEPS = {
  invite: { title: 'Invite your colleagues', icon: 'fa-user-plus', body: renderInviteBody },
  community: { title: 'Join a community', icon: 'fa-users', body: renderCommunityBody },
  event: { title: 'Register for an event', icon: 'fa-calendar-alt', body: renderEventBody },
  factbook: { title: 'Read the Factbook', icon: 'fa-book-open', body: renderFactbookBody },
  committee: {
    title: 'Join a leadership committee',
    icon: 'fa-gavel',
    body: renderCommitteeBody,
    meta: () => (state.committeeAppsOpen ? 'Applications open' : 'Applications closed'),
  },
};

function renderStep(stepId) {
  const step = STEPS[stepId];
  const done = state.completed[stepId];
  const expanded = state.expanded === stepId;
  const meta = step.meta?.();
  return `
    <li class="acw-step ${done ? 'is-done' : ''} ${expanded ? 'is-expanded' : ''}">
      <button type="button" class="acw-step__head" data-action="toggle-step" data-step="${stepId}" aria-expanded="${expanded}">
        <span class="acw-step__status" aria-hidden="true">
          <i class="fas ${done ? 'fa-check' : step.icon}"></i>
        </span>
        <span class="acw-step__title">
          ${step.title}
          ${done ? '<span class="sr-only">(complete)</span>' : ''}
          ${meta && !done ? `<small class="acw-step__meta">${meta}</small>` : ''}
        </span>
        <i class="fas fa-chevron-down acw-step__chevron" aria-hidden="true"></i>
      </button>
      ${expanded ? `<div class="acw-step__body">${step.body()}</div>` : ''}
    </li>`;
}

function renderCompletionCard() {
  const mount = document.getElementById('acw-profile-completion');
  if (!mount) return;
  const done = STEP_IDS.filter((id) => state.completed[id]).length;
  const total = STEP_IDS.length;
  mount.innerHTML = `
    <div class="portlet-title">
      <div class="caption">Complete Your Profile</div>
    </div>
    <div class="acw-completion__summary">
      ${renderRing(done, total)}
      <div class="acw-completion__intro">
        <h4>${done === total ? "You're all set!" : 'Get more from your membership'}</h4>
        <p>${
          done === total
            ? `You've completed every step. Thanks for driving ${COMPANY_NAME}'s engagement.`
            : `Finish ${total - done} more ${total - done === 1 ? 'step' : 'steps'} to unlock the full value of ${COMPANY_NAME}'s Auto Care membership.`
        }</p>
      </div>
    </div>
    <ol class="acw-steps">${STEP_IDS.map(renderStep).join('')}</ol>`;
}

// ── Member tenure odometer (mechanical drums beside the page title) ───────────
function ensureTenureBarMount() {
  const title = document.querySelector('#main_content_TopBanner .page-title');
  if (!title) return null;

  let heading = title.closest('.acw-page-heading');
  if (!heading) {
    heading = document.createElement('div');
    heading.className = 'acw-page-heading';
    title.parentNode.insertBefore(heading, title);
    heading.appendChild(title);
  }

  let mount = document.getElementById('acw-tenure-bar');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'acw-tenure-bar';
    mount.className = 'acw-tenure-bar';
    heading.appendChild(mount);
  }
  return mount;
}

function buildOdometerDrum(digitIndex) {
  const digits = Array.from({ length: 10 }, (_, n) => `<span class="acw-odometer__digit">${n}</span>`).join('');
  return `<span class="acw-odometer__drum" data-drum="${digitIndex}" aria-hidden="true"><span class="acw-odometer__strip" data-strip="${digitIndex}">${digits}</span></span>`;
}

function renderTenureBar() {
  const mount = ensureTenureBarMount();
  if (!mount) return;

  const years = Math.max(0, Math.min(10 ** ODOMETER_DIGITS - 1, MEMBER_TENURE_YEARS));
  const padded = String(years).padStart(ODOMETER_DIGITS, '0');
  const yearLabel = years === 1 ? 'year' : 'years';

  if (mount.dataset.odometerMounted !== '1') {
    mount.dataset.odometerMounted = '1';
    mount.innerHTML = `
      <div class="acw-tenure-bar__meter">
        <div
          class="acw-odometer"
          role="img"
          aria-label="Member tenure: ${years} ${yearLabel}"
          data-target="${padded}"
        >${Array.from({ length: ODOMETER_DIGITS }, (_, i) => buildOdometerDrum(i)).join('')}</div>
        <p class="acw-tenure-bar__caption">years with Auto Care</p>
      </div>
      <a class="acw-tenure-bar__cta" href="${DRIVE_PREVIEW_URL}">My Auto Care</a>`;
    requestAnimationFrame(() => requestAnimationFrame(() => spinOdometer(mount)));
  }
}

function spinOdometer(mount) {
  const odometer = mount.querySelector('.acw-odometer');
  if (!odometer || odometer.dataset.spun === '1') return;
  odometer.dataset.spun = '1';

  const target = odometer.getAttribute('data-target') ?? '00';
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sample = odometer.querySelector('.acw-odometer__digit');
  const digitHeight =
    sample?.getBoundingClientRect().height ||
    Number.parseFloat(getComputedStyle(odometer).getPropertyValue('--acw-odo-digit-h')) ||
    36;

  odometer.querySelectorAll('[data-strip]').forEach((strip) => {
    const index = Number(strip.getAttribute('data-strip'));
    const digit = Number(target[index] ?? 0);
    const offset = -digit * digitHeight;
    if (reducedMotion) {
      strip.style.transform = `translateY(${offset}px)`;
      return;
    }
    strip.classList.add('is-rolling');
    strip.style.setProperty('--acw-odo-delay', `${index * 120}ms`);
    strip.style.setProperty('--acw-odo-duration', `${1.1 + (ODOMETER_DIGITS - 1 - index) * 0.25}s`);
    strip.style.transform = `translateY(${offset}px)`;
  });
}

// ── Slim header: logo + Autocare.org on footer-shaped orange bar ──────────────
function ensureSlimHeader() {
  const header = document.querySelector('.page-header');
  const logo = document.querySelector('.page-header .header-logo');
  if (!header || !logo || header.dataset.slimHeader === '1') return;

  header.dataset.slimHeader = '1';
  const bar = document.createElement('div');
  bar.className = 'acw-slim-header';
  logo.replaceWith(bar);
  bar.appendChild(logo);

  const cta = document.createElement('a');
  cta.className = 'acw-slim-header__cta';
  cta.href = 'https://www.autocare.org/';
  cta.target = '_blank';
  cta.rel = 'noopener noreferrer';
  cta.innerHTML = 'Autocare.org <i class="fas fa-arrow-right" aria-hidden="true"></i>';
  bar.appendChild(cta);

  const content = header.querySelector('.page-header__content');
  if (content) {
    content.removeAttribute('aria-hidden');
    content.classList.remove('mobile-menu-was-open');
  }
}

// ── Static stand-ins for widgets that load from the live server ───────────────
function fillLiveWidgets() {
  document.querySelectorAll('.lLoadingMembership').forEach((el) => (el.hidden = true));
  document.querySelectorAll('.lCurrentMembership').forEach((el) => {
    el.innerHTML = `<i class="icon-certificate"></i> Member through ${COMPANY_NAME}`;
  });
  document.querySelectorAll('.profile-membership-header-spinner').forEach((el) => {
    el.innerHTML = `<p class="acw-static"><strong>${COMPANY_NAME}</strong><br />Manufacturer Member &middot; Active through 12/31/2026</p>`;
  });
}

// ── Demo controls ──────────────────────────────────────────────────────────────
function renderControls() {
  if (new URLSearchParams(window.location.search).get('controls') === '0') return;
  let panel = document.getElementById('acw-controls');
  if (!panel) {
    panel = document.createElement('aside');
    panel.id = 'acw-controls';
    panel.className = 'acw-controls';
    panel.setAttribute('aria-label', 'Mockup controls');
    document.body.appendChild(panel);
  }
  panel.classList.toggle('is-collapsed', state.controlsCollapsed);
  panel.innerHTML = `
    <button type="button" class="acw-controls__toggle" data-action="toggle-controls" aria-expanded="${!state.controlsCollapsed}">
      <i class="fas fa-sliders-h" aria-hidden="true"></i> Mockup controls
    </button>
    ${
      state.controlsCollapsed
        ? ''
        : `<div class="acw-controls__body">
            <label><input type="checkbox" data-control="committeeAppsOpen" ${state.committeeAppsOpen ? 'checked' : ''} /> Committee applications open</label>
            <label><input type="checkbox" data-control="companyHasCommunityMembership" ${state.companyHasCommunityMembership ? 'checked' : ''} /> Company has community membership</label>
            <button type="button" class="btn btn-xs default" data-action="reset">Reset progress</button>
          </div>`
    }`;
}

function render() {
  renderCompletionCard();
  renderTenureBar();
  renderControls();
}

// ── Events ─────────────────────────────────────────────────────────────────────
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

document.addEventListener('click', (event) => {
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;

  const deadLink = target.closest('a[href="#"]');
  if (deadLink) event.preventDefault();

  const actionEl = target.closest('[data-action]');
  const action = actionEl?.getAttribute('data-action');

  if (action === 'toggle-step') {
    const stepId = actionEl.getAttribute('data-step');
    setState({ expanded: state.expanded === stepId ? null : stepId });
    return;
  }
  if (action === 'send-invite') {
    sendInvite();
    return;
  }
  if (action === 'join-community') {
    const id = actionEl.getAttribute('data-community');
    const community = COMMUNITIES.find((c) => c.id === id);
    setState({
      joinedCommunities: [...new Set([...state.joinedCommunities, id])],
      completed: { ...state.completed, community: true },
    });
    showToast(`You joined ${community?.name ?? 'the community'} (mockup)`);
    return;
  }
  if (action === 'toggle-controls') {
    setState({ controlsCollapsed: !state.controlsCollapsed });
    return;
  }
  if (action === 'reset') {
    setState({ ...structuredClone(DEFAULT_STATE), controlsCollapsed: state.controlsCollapsed });
    showToast('Mockup progress reset');
    return;
  }

  const completeEl = target.closest('[data-complete]');
  if (completeEl) {
    // Let the new tab open first, then reflect the completed step.
    const stepId = completeEl.getAttribute('data-complete');
    window.setTimeout(() => markComplete(stepId), 400);
  }
});

function sendInvite() {
  const input = document.getElementById('acw-invite-email');
  const error = document.querySelector('.acw-invite__error');
  const email = input?.value.trim() ?? '';
  if (!EMAIL_PATTERN.test(email)) {
    if (error) error.hidden = false;
    input?.focus();
    return;
  }
  setState({
    invitesSent: [...new Set([...state.invitesSent, email])],
    completed: { ...state.completed, invite: true },
  });
  showToast(`Invite sent to ${email} (mockup — no email was sent)`);
}

// The whole Impexium page is one <form>; never let it submit.
document.addEventListener('submit', (event) => event.preventDefault());

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  if (event.target instanceof HTMLElement && event.target.id === 'acw-invite-email') {
    event.preventDefault();
    sendInvite();
  }
});

document.addEventListener('change', (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const key = input.getAttribute('data-control');
  if (!key) return;
  setState({ [key]: input.checked, expanded: key === 'committeeAppsOpen' ? 'committee' : 'community' });
});

ensureSlimHeader();
fillLiveWidgets();
render();
