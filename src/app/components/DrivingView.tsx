import { useState, useEffect, useCallback, useRef, useLayoutEffect, Fragment, lazy, Suspense, type ReactNode } from 'react';
import { motion, AnimatePresence, LayoutGroup, animate, useMotionValue, useTransform } from 'motion/react';
import { JourneyCounterGauge, JOURNEY_GAUGE_SECTION_EMBED_WIDE_SIZE } from './JourneyCounterGauge';
import { CommunityLogoGauge } from './CommunityLogoGauge';
import { LazyLottie } from './LazyLottie';
import { GpsUiControls } from './GpsUiControls';
import { JourneyNavDriverMarker } from './JourneyNavDriverMarker';
import {
  GpsPopupContent,
  GpsAttendanceBottomBar,
  GpsMapControlTray,
  TURN_RIGHT_PATH,
} from './GpsNavPopupContent';
import {
  DashboardHoodArch,
  DashboardPanelArch,
  isTirePhase,
  type HoodNavTransition,
  type HoodPhase,
  type TirePhase,
} from './MapSimulation';
import carStartSound from '../../assets/car-start-drive-off.mp3';
import aapexLogoUrl from '../../assets/aapex-logo.svg';
import { playJourneySlideOutcomeSound } from '@/lib/journeySlideSound';
import {
  playNoInPersonEventsAlertSound,
  playInPersonEventsAchievementSound,
  playWebinarAttendanceOutcomeSound,
  startAttendanceCalculatingSound,
  stopAttendanceCalculatingSound,
} from '@/lib/journeyAttendanceSound';
import {
  playAapexArrivalAlertSound,
  playAapex2026RerouteAlertSound,
} from '@/lib/journeyAapexSound';
import { stopHoodStandardsDataProcessingBeep } from '@/lib/hoodStandardsClickSound';
import { playUiClickSound, primeUiClickSoundSession } from '@/lib/uiClickSound';
import { isAppAudioMuted, playAppAudio } from '@/lib/appAudio';
import { loadDrivingAnimation } from '@/lib/lazyLottieData';
import { useMobileViewport } from '@/lib/useMobileViewport';
import {
  reportToAnalyticsContext,
  trackAnalyticsEvent,
  trackAnalyticsEventOnce,
} from '@/lib/analytics/trackEvent';
import { DashboardPrndl } from './DashboardPrndl';
import { DashboardWideDecor } from './DashboardWideDecor';
import { EXTERNAL_CTA_LINKS } from '@/lib/externalCtaLinks';
import { BRAND_PRIMARY } from '@/lib/brandColors';
import {
  buildJourneySections,
  type JourneyCombinedItem,
  type JourneyCombinedSection,
  type JourneySection,
} from '@/lib/buildJourneySections';
import {
  getAapex2026DetailMessage,
  getInitialTirePhase,
  getWebinarCopy,
} from '@/lib/contentVariants';
import { DRIVE_PAGE_URL, getEmbedConfig, type EmbedSection } from '@/lib/embedConfig';
import {
  JOURNEY_CALCULATING_HOLD_MS,
  JOURNEY_NAV_MAP_ENTER_EVENT,
  JOURNEY_NAV_MAP_REPAINT_EVENT,
  JOURNEY_SCENE_SLIDE_MS,
  JOURNEY_SCENE_SLIDE_TRANSITION,
  JOURNEY_SCENE_TRANSITION,
} from '@/lib/journeySceneTiming';
import { prefersReducedMotion } from '@/lib/browserCompat';
import {
  DRIVING_LOTTIE_PLAYBACK_SPEED,
  JOURNEY_GAUGE_DURATION_MS,
  scalePlaybackMs,
  scalePlaybackS,
} from '@/lib/experienceAnimationTiming';
import type { EventsMetrics, WrappedReport } from '@/types/wrappedReport';
import { LicensePlate } from './LicensePlate';

const INTRO_WELCOME_GREETING = 'Welcome,';

const JourneyNavMapAnimation = lazy(() =>
  import('./JourneyNavMapAnimation').then((module) => ({
    default: module.JourneyNavMapAnimation,
  })),
);

const LazyFullDiagnosticsPanel = lazy(() =>
  import('./FullDiagnosticsPanel').then((module) => ({
    default: module.FullDiagnosticsPanel,
  })),
);

const STARS = Array.from({ length: 45 }, (_, i) => ({
  x: `${(i * 37 + 13) % 100}%`,
  y: `${(i * 23 + 7) % 45}%`,
  size: i % 5 === 0 ? 2.5 : i % 3 === 0 ? 2 : 1.5,
  opacity: 0.35 + (i % 6) * 0.1,
}));

const SUN_RISE_BOTTOM_Y = 92;
const SUN_RISE_TOP_Y = -108;
const SKY_SUNRISE_DURATION_S = scalePlaybackS(20);

const FOLLOW_UP_SLIDE_TEXTS = [
  'This report brings your engagement to life—showing how your team connected with the Auto Care Association through events, insights, and initiatives throughout the year.',
  'Each touchpoint helps you stay informed, build relationships, and drive your business forward.',
  "Here's your year in motion.",
];

/** Slide 0 = welcome; slides 1–3 = FOLLOW_UP_SLIDE_TEXTS */
const DRIVING_SLIDE_COUNT = 1 + FOLLOW_UP_SLIDE_TEXTS.length;
const SKY_SUNRISE_ANIMATION = { duration: SKY_SUNRISE_DURATION_S, ease: [0.35, 0, 0.25, 1] as const };
const INTRO_LAYOUT_TRANSITION = {
  duration: 1.35,
  ease: [0.22, 1, 0.36, 1] as const,
};
const INTRO_START_BUTTON_TRANSITION = {
  duration: 1.75,
  ease: [0.16, 1, 0.3, 1] as const,
};
const LICENSE_PLATE_EXIT_TRANSITION = {
  duration: 1.5,
  ease: [0.22, 1, 0.36, 1] as const,
};

type DashboardPanelNavBridge = {
  back: () => void;
  next: () => void;
  canBack: boolean;
  canNext: boolean;
};

type RegisterDashboardNav = (
  bridge: DashboardPanelNavBridge | null,
  owner: object,
) => void;

type Screen = 'journey' | 'hood' | 'diagnostics';

/** Bottom-center checkpoints (tires shares the hood screen with a different phase). */
type NavCheckpoint = 'journey' | 'hood' | 'tires' | 'diagnostics';

const NAV_ITEMS: { id: NavCheckpoint; label: string }[] = [
  { id: 'journey', label: 'Your Journey' },
  { id: 'hood', label: 'Under the Hood' },
  { id: 'tires', label: 'Kick the Tires' },
  { id: 'diagnostics', label: 'Full Diagnostics' },
];

function getActiveNavCheckpoint(
  screen: Screen | null,
  hoodPhase: HoodPhase,
): NavCheckpoint | null {
  if (!screen) return null;
  if (screen === 'hood') return isTirePhase(hoodPhase) ? 'tires' : 'hood';
  return screen;
}

const DIAGNOSTICS_TRANSITION_MS = 2000;

// ── Diagnostics handoff (after Kick the Tires) ─────────────────────────────────
function DiagnosticsTransition() {
  return (
    <motion.div
      className="diagnostics-flow diagnostics-flow--transition"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
    >
      <p className="diagnostics-flow__message">completing your diagnostics</p>
    </motion.div>
  );
}

/** Placeholder until final scene art direction is provided */
function FinalScenePlaceholder() {
  return (
    <motion.div
      className="diagnostics-flow diagnostics-flow--final"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.5 }}
    />
  );
}

// ── Full Diagnostics dashboard layout ─────────────────────────────────────────
function FullDiagnostics({
  onBackToStart,
  report,
}: {
  onBackToStart: () => void;
  report: WrappedReport;
}) {
  return (
    <motion.div
      className="absolute inset-0 bg-black z-40 overflow-hidden"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
    >
      <Suspense fallback={null}>
        <LazyFullDiagnosticsPanel onBackToStart={onBackToStart} report={report} />
      </Suspense>
    </motion.div>
  );
}

// Left-pointing arrow from left-solid-full__1_.svg (viewBox 0 0 640 640)
const ARROW_PATH = 'M105.4 342.6C92.9 330.1 92.9 309.8 105.4 297.3L265.4 137.3C274.6 128.1 288.3 125.4 300.3 130.4C312.3 135.4 320 147.1 320 160L320 256L496 256C522.5 256 544 277.5 544 304L544 336C544 362.5 522.5 384 496 384L320 384L320 480C320 492.9 312.2 504.6 300.2 509.6C288.2 514.6 274.5 511.8 265.3 502.7L105.3 342.7z';
const ARROW_SIZE = 'clamp(28px, 3.5vw, 36px)';

function StartButton({
  onClick,
  inactive = false,
}: {
  onClick?: () => void;
  inactive?: boolean;
}) {
  return (
    <button
      type="button"
      className={[
        'landing-push-start',
        inactive ? 'landing-push-start--inactive' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={inactive ? undefined : onClick}
      aria-label="Push to start"
      disabled={inactive}
      tabIndex={inactive ? -1 : 0}
    >
      <span className="landing-push-start__glow" aria-hidden />
      <span className="landing-push-start__power-symbol" aria-hidden>
        <svg className="landing-push-start__power-svg" viewBox="0 0 64 64" focusable="false">
          <circle cx="32" cy="32" r="21" fill="none" stroke="currentColor" strokeWidth="2.75" />
          <path
            d="M32 16V6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.75"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="landing-push-start__label">
        <span className="landing-push-start__action">Start</span>
      </span>
    </button>
  );
}

type DialTilt = 'center' | 'left' | 'right';

function InfotainmentHeadunitFrame({
  className,
  contentClassName,
  children,
}: {
  className?: string;
  contentClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={['infotainment-headunit__frame', className].filter(Boolean).join(' ')}>
      <span className="infotainment-headunit__shade infotainment-headunit__shade--tl" aria-hidden />
      <span className="infotainment-headunit__shade infotainment-headunit__shade--tr" aria-hidden />
      <span className="infotainment-headunit__shade infotainment-headunit__shade--bl" aria-hidden />
      <span className="infotainment-headunit__shade infotainment-headunit__shade--br" aria-hidden />
      <span className="infotainment-headunit__facet infotainment-headunit__facet--tl" aria-hidden />
      <span className="infotainment-headunit__facet infotainment-headunit__facet--tr" aria-hidden />
      <span className="infotainment-headunit__facet infotainment-headunit__facet--bl" aria-hidden />
      <span className="infotainment-headunit__facet infotainment-headunit__facet--br" aria-hidden />
      <div
        className={['infotainment-headunit__frame-content', contentClassName]
          .filter(Boolean)
          .join(' ')}
      >
        {children}
      </div>
    </div>
  );
}

function HeadunitNavButton({
  label,
  onClick,
  disabled,
  side,
  hintGlow = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  side: 'left' | 'right';
  hintGlow?: boolean;
}) {
  return (
    <button
      type="button"
      className={[
        'infotainment-headunit__softkey',
        'infotainment-headunit__nav-btn',
        `infotainment-headunit__nav-btn--${side}`,
        hintGlow ? 'infotainment-headunit__nav-btn--hint-glow' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onClick}
      disabled={disabled}
    >
      {label}
    </button>
  );
}

function HeadunitChevronNavButton({
  direction,
  onClick,
  disabled,
  ariaLabel,
  href,
}: {
  direction: 'left' | 'right';
  onClick?: () => void;
  disabled?: boolean;
  ariaLabel?: string;
  /** When set, renders as a link (preferred for iframe exit CTAs). */
  href?: string;
}) {
  const side = direction === 'left' ? 'left' : 'right';
  const className = `infotainment-headunit__softkey infotainment-headunit__nav-btn infotainment-headunit__nav-btn--chevron infotainment-headunit__nav-btn--${side}`;
  const label =
    ariaLabel ?? (direction === 'left' ? 'previous section' : 'next section');
  const chevron = (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {direction === 'left' ? (
        <path d="M15 19l-7-7 7-7" />
      ) : (
        <path d="M9 5l7 7-7 7" />
      )}
    </svg>
  );

  if (href && !disabled) {
    return (
      <a
        className={className}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        onClick={onClick}
      >
        {chevron}
      </a>
    );
  }

  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
    >
      {chevron}
    </button>
  );
}

function HeadunitDialButton({
  direction,
  onClick,
  disabled,
  label,
  hintGlow = false,
}: {
  direction: 'back' | 'next';
  onClick: () => void;
  disabled?: boolean;
  label: string;
  hintGlow?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const tilt: DialTilt =
    hovered && !disabled ? (direction === 'back' ? 'left' : 'right') : 'center';

  return (
    <button
      type="button"
      className={[
        'infotainment-headunit__dial-btn',
        `infotainment-headunit__dial-btn--${direction}`,
        hintGlow ? 'infotainment-headunit__dial-btn--hint-glow' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setHovered(true)}
      onBlur={() => setHovered(false)}
      aria-label={label}
    >
      <div
        className={`infotainment-console__dial infotainment-console__dial--nav infotainment-console__dial--tilt-${tilt}`}
        aria-hidden
      >
        <span className="infotainment-console__dial-ring" />
        <span className="infotainment-console__dial-cap infotainment-console__dial-cap--nav">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25">
            {direction === 'back' ? (
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            ) : (
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            )}
          </svg>
        </span>
      </div>
    </button>
  );
}

const INTRO_ROLL_PX_PER_S = 48;
const INTRO_ROLL_WELCOME_HOLD_S = 1.2;

/** All intro copy as one credits-style roll (`?journeyLayout=combined`); fires `onComplete` once it scrolls off. */
function IntroCreditRoll({
  welcomeName,
  onComplete,
}: {
  welcomeName: string;
  onComplete: () => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const welcomeRef = useRef<HTMLDivElement>(null);
  const y = useMotionValue(0);
  const controlsRef = useRef<ReturnType<typeof animate> | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const reduceMotion = prefersReducedMotion();

  useLayoutEffect(() => {
    if (reduceMotion) return;
    const viewport = viewportRef.current;
    const content = contentRef.current;
    const welcome = welcomeRef.current;
    if (!viewport || !content || !welcome) return;
    const startY = (viewport.clientHeight - welcome.offsetHeight) / 2;
    const endY = -content.offsetHeight;
    y.set(startY);
    const controls = animate(y, endY, {
      delay: INTRO_ROLL_WELCOME_HOLD_S,
      duration: (startY - endY) / INTRO_ROLL_PX_PER_S,
      ease: 'linear',
      onComplete: () => {
        controlsRef.current = null;
        onCompleteRef.current();
      },
    });
    controlsRef.current = controls;
    return () => {
      controlsRef.current = null;
      controls.stop();
    };
  }, [reduceMotion, y]);

  return (
    <div
      ref={viewportRef}
      className={`intro-roll${reduceMotion ? ' intro-roll--static' : ''}`}
      onPointerEnter={() => controlsRef.current?.pause()}
      onPointerLeave={() => controlsRef.current?.play()}
    >
      <motion.div ref={contentRef} className="intro-roll__content" style={reduceMotion ? undefined : { y }}>
        <div ref={welcomeRef} className="intro-slide__welcome">
          <p className="intro-slide__text">{INTRO_WELCOME_GREETING}</p>
          <p className="intro-slide__text intro-slide__text--company">{welcomeName}</p>
        </div>
        {FOLLOW_UP_SLIDE_TEXTS.map((text) => (
          <p key={text} className="intro-slide__text">
            {text}
          </p>
        ))}
      </motion.div>
    </div>
  );
}

function InfotainmentHeadUnit({
  currentSlide,
  onBack,
  onNext,
  backDisabled,
  companyName,
  memberDisplayName,
}: {
  currentSlide: number;
  onBack: () => void;
  onNext: () => void;
  backDisabled: boolean;
  companyName: string;
  memberDisplayName?: string;
}) {
  const glowBack = currentSlide >= 1;
  const introRoll = getEmbedConfig().journeyLayout === 'combined';
  const welcomeName = memberDisplayName ? `${memberDisplayName}, ${companyName}` : companyName;

  return (
    <motion.div
      className="infotainment-headunit"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 6 }}
      transition={{ ...INTRO_LAYOUT_TRANSITION, delay: 0.06 }}
    >
      <InfotainmentHeadunitFrame contentClassName="infotainment-headunit__layout infotainment-headunit__layout--intro">
        <div className="infotainment-headunit__main">
          <div className="infotainment-headunit__screen-well">
            <div className="infotainment-console__screen infotainment-console__screen--glossy">
              <div className="pre-journey-stage__intro-panel">
                <div className="infotainment-console__screen-glass" aria-hidden />
                <div className="pre-journey-stage__intro-text">
                  {introRoll ? (
                    <IntroCreditRoll welcomeName={welcomeName} onComplete={onNext} />
                  ) : (
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={currentSlide}
                      className="intro-slide__copy"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.55, ease: INTRO_LAYOUT_TRANSITION.ease }}
                    >
                      {currentSlide === 0 ? (
                        <div className="intro-slide__welcome">
                          <p className="intro-slide__text">{INTRO_WELCOME_GREETING}</p>
                          <p className="intro-slide__text intro-slide__text--company">
                            {welcomeName}
                          </p>
                        </div>
                      ) : (
                        <p className="intro-slide__text">
                          {FOLLOW_UP_SLIDE_TEXTS[currentSlide - 1]}
                        </p>
                      )}
                    </motion.div>
                  </AnimatePresence>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="infotainment-headunit__control-tray" aria-label="Slide navigation">
          <div className="infotainment-headunit__control-group infotainment-headunit__control-group--left">
            <HeadunitDialButton
              direction="back"
              onClick={onBack}
              disabled={backDisabled}
              label="Previous slide"
              hintGlow={glowBack}
            />
            <HeadunitNavButton
              label="Back"
              onClick={onBack}
              disabled={backDisabled}
              side="left"
              hintGlow={glowBack}
            />
          </div>
          <div className="infotainment-headunit__control-group infotainment-headunit__control-group--right">
            <HeadunitNavButton label={introRoll ? 'Skip' : 'Next'} onClick={onNext} side="right" hintGlow />
            <HeadunitDialButton
              direction="next"
              onClick={onNext}
              label={introRoll ? 'Skip intro' : 'Next slide'}
              hintGlow
            />
          </div>
        </div>
      </InfotainmentHeadunitFrame>
    </motion.div>
  );
}

function PreJourneyStage({
  phase,
  currentSlide,
  onStart,
  onBack,
  onNext,
  companyName,
  memberDisplayName,
}: {
  phase: 'landing' | 'intro';
  currentSlide: number;
  onStart: () => void;
  onBack: () => void;
  onNext: () => void;
  companyName: string;
  memberDisplayName?: string;
}) {
  const showStartButton = phase === 'landing';

  return (
    <div
      className={[
        'pre-journey-stage',
        phase === 'intro' ? 'pre-journey-stage--intro' : 'pre-journey-stage--landing',
      ].join(' ')}
    >
      <div className="infotainment-console">
        {phase === 'landing' ? (
          <div className="infotainment-console__display">
            {showStartButton ? (
              <motion.div className="pre-journey-stage__start-float">
                <StartButton onClick={onStart} />
              </motion.div>
            ) : null}
          </div>
        ) : (
          <InfotainmentHeadUnit
            currentSlide={currentSlide}
            onBack={onBack}
            onNext={onNext}
            backDisabled={currentSlide === 0}
            companyName={companyName}
            memberDisplayName={memberDisplayName}
          />
        )}
      </div>
    </div>
  );
}

// Nav row sits 20px below the arch peak (which is at the panel's very top center).
const NAV_TOP = '20px';
// Text area: nav top (20px) + nav height (arrow size) + 45px gap (25px original + 20px extra)
const TEXT_TOP = 'calc(20px + clamp(28px, 3.5vw, 36px) + 45px)';
const COUNTER_MOBILE_BREAKPOINT = 640;

const DASHBOARD_VENT_SYNC_SELECTORS = [
  '.journey-counter-panel__frame',
  '.infotainment-headunit__main',
  '.infotainment-console__display',
  '.pre-journey-stage__intro-panel',
  '.pre-journey-stage__start-float',
  '.journey-layout__nav-message-panel',
] as const;

function useDashboardVentMetrics(
  panelRef: React.RefObject<HTMLDivElement | null>,
  enabled: boolean,
) {
  useLayoutEffect(() => {
    if (!enabled) return;
    const panel = panelRef.current;
    if (!panel) return;

    const resolveTarget = (): HTMLElement | null => {
      for (const selector of DASHBOARD_VENT_SYNC_SELECTORS) {
        const element = panel.querySelector(selector);
        if (element instanceof HTMLElement && element.getBoundingClientRect().height > 0) {
          return element;
        }
      }
      return null;
    };

    let observedTarget: HTMLElement | null = null;

    const update = () => {
      const root = panelRef.current;
      if (!root) return;

      const target = resolveTarget();

      if (target !== observedTarget) {
        if (observedTarget) {
          resizeObserver.unobserve(observedTarget);
        }
        observedTarget = target;
        if (target) {
          resizeObserver.observe(target);
        }
      }

      if (!target) {
        root.style.removeProperty('--dashboard-vent-height');
        root.style.removeProperty('--dashboard-vent-top');
        return;
      }

      const panelRect = root.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      root.style.setProperty('--dashboard-vent-height', `${Math.round(targetRect.height)}px`);
      root.style.setProperty('--dashboard-vent-top', `${Math.round(targetRect.top - panelRect.top)}px`);
    };

    const resizeObserver = new ResizeObserver(() => scheduleUpdate());
    let updateRafId = 0;

    const scheduleUpdate = () => {
      if (updateRafId) return;
      updateRafId = requestAnimationFrame(() => {
        updateRafId = 0;
        update();
      });
    };

    scheduleUpdate();
    resizeObserver.observe(panel);

    const mutationObserver = new MutationObserver(scheduleUpdate);
    mutationObserver.observe(panel, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });

    window.addEventListener('resize', scheduleUpdate);

    const syncTimers = [
      window.setTimeout(scheduleUpdate, 80),
      window.setTimeout(scheduleUpdate, 420),
    ];

    return () => {
      if (updateRafId) cancelAnimationFrame(updateRafId);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
      syncTimers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [enabled, panelRef]);
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(prefersReducedMotion);

  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mql.matches);
    mql.addEventListener('change', onChange);
    onChange();
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

function useIsCounterMobile() {
  const [isCounterMobile, setIsCounterMobile] = useState(false);

  useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${COUNTER_MOBILE_BREAKPOINT}px)`);
    const onChange = () => setIsCounterMobile(mql.matches);
    mql.addEventListener('change', onChange);
    onChange();
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return isCounterMobile;
}

const JOURNEY_END_GPS_PHASE = 4;

const JOURNEY_MAP_PANEL_MAX_HEIGHT = 520;
const DRIVING_FOOTER_HEIGHT_PX = 96;
const DRIVING_MOBILE_DASHBOARD_HEIGHT_PX = 373;

function estimateMobileBackdropBottomPx(): number {
  return DRIVING_FOOTER_HEIGHT_PX + DRIVING_MOBILE_DASHBOARD_HEIGHT_PX;
}

// ── GPS Nav sequence ───────────────────────────────────────────────────────────

function JourneyNavCornerNav({
  onBack,
  onNext,
  backLabel = 'back',
  nextLabel = 'next',
  nextDisabled = false,
}: {
  onBack: () => void;
  onNext: () => void;
  backLabel?: string;
  nextLabel?: string;
  nextDisabled?: boolean;
}) {
  return (
    <div className="journey-nav-corner-nav">
      <button type="button" className="journey-nav-corner-nav__btn journey-nav-corner-nav__btn--back" onClick={onBack}>
        {backLabel}
      </button>
      <button
        type="button"
        className="journey-nav-corner-nav__btn journey-nav-corner-nav__btn--next"
        onClick={onNext}
        disabled={nextDisabled}
      >
        {nextLabel}
      </button>
    </div>
  );
}

function getJourneyNavStackPhases(visiblePopupPhase: number | null): number[] {
  if (visiblePopupPhase === 3) return [3];
  return [];
}

type ArrivalStep = 'arrived' | 'rerouting';

function JourneyNavArrivalOverlay({
  step,
  aapexExhibitor = false,
  onClose,
}: {
  step: ArrivalStep;
  aapexExhibitor?: boolean;
  /** Makes the overlay a dismissible dialog (unified map). */
  onClose?: () => void;
}) {
  const isRerouting = step === 'rerouting';

  useEffect(() => {
    if (!onClose) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <motion.div
      className={`journey-nav-arrival${onClose ? ' journey-nav-arrival--dismissible' : ''}`}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: scalePlaybackS(0.38), ease: [0.4, 0, 0.2, 1] }}
    >
      {onClose ? (
        <button
          type="button"
          className="journey-nav-arrival__scrim"
          aria-label="Close"
          tabIndex={-1}
          onClick={onClose}
        />
      ) : null}
      <div
        className={`journey-nav-arrival__card${isRerouting ? ' journey-nav-arrival__card--rerouting' : ''}`}
        role={onClose ? 'dialog' : undefined}
        aria-modal={onClose ? true : undefined}
        aria-label={onClose ? (isRerouting ? 'Re-routing to AAPEX 2026' : 'You made it to AAPEX 2025') : undefined}
      >
        {onClose ? (
          <button
            type="button"
            className="journey-nav-arrival__close"
            aria-label="Close"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        ) : null}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            className="journey-nav-arrival__content"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: scalePlaybackS(0.28), ease: [0.4, 0, 0.2, 1] }}
          >
            <div className="journey-nav-arrival__icon" aria-hidden>
              {isRerouting ? (
                <svg viewBox="0 0 640 640" className="journey-nav-arrival__route-icon" aria-hidden>
                  <path d={TURN_RIGHT_PATH} fill="currentColor" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="1.75" />
                  <path
                    d="M8 12.5l2.5 2.5L16 9"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>
            <p className="journey-nav-arrival__eyebrow">
              {isRerouting ? 'Re-routing to' : 'YOU MADE IT'}
            </p>
            {isRerouting ? (
              <img
                src={aapexLogoUrl}
                alt="AAPEX 2026"
                className="journey-nav-arrival__destination-logo"
              />
            ) : (
              <p className="journey-nav-arrival__destination">AAPEX 2025</p>
            )}
            <p
              className={`journey-nav-arrival__detail${isRerouting ? ' journey-nav-arrival__detail--lead' : ''}`}
            >
              {isRerouting
                ? getAapex2026DetailMessage(aapexExhibitor)
                : 'Thank you for Attending AAPEX 2025.'}
            </p>
            {isRerouting ? (
              <div className="journey-nav-arrival__actions">
                <a
                  href={EXTERNAL_CTA_LINKS.aapex2026}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="journey-nav-arrival__btn journey-nav-arrival__btn--aapex"
                >
                  AAPEX 2026
                </a>
              </div>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

type HoodEntryPhase =
  | 'sliding-dashboard'
  | 'fading-to-black'
  | 'hood-panel-rising'
  | 'hood-panel-falling';

/** Matches tire hub ground rise (`HOOD_PANEL_SLIDE_MS` in MapSimulation). */
const HOOD_ENTRY_DASHBOARD_EXIT_MS = 0.68;
const HOOD_ENTRY_PANEL_RISE_MS = 0.7;
const HOOD_BACKDROP_FADE_MS = 0.7;

function gpsAdvanceLabel(phase: number): string {
  if (phase === 2) return 'next';
  if (phase === 3) return 'next';
  return 'next';
}

/** Matches `.gps-icon-hourglass--loading` — one 2.2s cycle contains two 180° flips. */
const HOURGLASS_FLIP_CYCLE_MS = 2200;
const HOURGLASS_FLIPS_BEFORE_ATTENDANCE_REVEAL = 3;
const ATTENDANCE_CALCULATING_MS = Math.round(
  (HOURGLASS_FLIP_CYCLE_MS * HOURGLASS_FLIPS_BEFORE_ATTENDANCE_REVEAL) / 2,
);
const CAR_START_TRIM_S = 0.5;
const EVENT_BAR_FILL_MS = scalePlaybackMs(2000);
const GPS_POPUP_EXIT_MS = scalePlaybackMs(500);

function GpsNavSection({
  onGoToHood,
  onGoBack,
  initialPhase = 1,
  uiSceneMotion,
  eventsMetrics,
  registerDashboardNav,
  allowLeaveToHood = true,
}: {
  onGoToHood: () => void;
  onGoBack: () => void;
  initialPhase?: number;
  eventsMetrics: EventsMetrics;
  uiSceneMotion?: {
    initial: { opacity: number };
    animate: { opacity: number };
    exit: { opacity: number };
    transition: typeof JOURNEY_SCENE_TRANSITION;
  };
  registerDashboardNav?: RegisterDashboardNav;
  /** When false (section-only journey embed), the final arrival screen has Back only. */
  allowLeaveToHood?: boolean;
}) {
  const attendanceTarget = eventsMetrics.attendancePct;
  const webinarTarget = eventsMetrics.webinarCount;
  const aapexAttended = eventsMetrics.aapexAttended !== false;
  const initialArrivalStep: ArrivalStep = aapexAttended ? 'arrived' : 'rerouting';
  const [phase, setPhase] = useState(initialPhase);
  const [dotCount, setDotCount] = useState(1);
  const [barW, setBarW] = useState(initialPhase >= 2 ? attendanceTarget : 0);
  const [hoursCount, setHoursCount] = useState(
    initialPhase >= 3 ? webinarTarget : 0,
  );
  const [popupMinimized, setPopupMinimized] = useState(false);
  const [attendanceCalculating, setAttendanceCalculating] = useState(false);
  const [arrivalStep, setArrivalStep] = useState<ArrivalStep>(initialArrivalStep);
  const [mapReplayKey, setMapReplayKey] = useState(0);
  const [leavingForHood, setLeavingForHood] = useState(false);
  const [visiblePopupPhase, setVisiblePopupPhase] = useState<number | null>(
    initialPhase >= 3 ? 3 : 2,
  );
  const [exitingToArrival, setExitingToArrival] = useState(false);
  const [attendanceRevealExpanded, setAttendanceRevealExpanded] = useState(false);
  const attendanceOutcomePlayedRef = useRef(false);
  const attendanceDetailsReady = barW >= attendanceTarget;
  const attendanceBarCompact =
    phase >= 3 ||
    attendanceCalculating ||
    (phase === 2 && !attendanceRevealExpanded);

  useEffect(() => {
    if (exitingToArrival) return;
    if (phase === 3) setVisiblePopupPhase(3);
    else if (phase >= 2) setVisiblePopupPhase(2);
    else if (phase === 1 && initialPhase === 1) setVisiblePopupPhase(2);
    else setVisiblePopupPhase(null);
  }, [phase, exitingToArrival, initialPhase]);

  useEffect(() => {
    if (phase !== 1) return;
    setDotCount(1);
    const iv = setInterval(() => setDotCount(d => (d === 3 ? 1 : d + 1)), 400);
    return () => clearInterval(iv);
  }, [phase]);

  useEffect(() => {
    if (initialPhase !== 1 || phase !== 1) return;
    const advanceTimer = window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent(JOURNEY_NAV_MAP_REPAINT_EVENT));
      setPhase(2);
    }, JOURNEY_CALCULATING_HOLD_MS);
    return () => window.clearTimeout(advanceTimer);
  }, [phase, initialPhase]);

  useEffect(() => {
    if (phase !== 2) return;
    if (initialPhase >= 2 && mapReplayKey === 0) {
      setAttendanceRevealExpanded(true);
      return;
    }
    setAttendanceRevealExpanded(false);
  }, [phase, initialPhase, mapReplayKey]);

  useEffect(() => {
    if (phase !== 2 || attendanceCalculating || !attendanceDetailsReady) return;
    if (initialPhase >= 2 && mapReplayKey === 0) return;
    setAttendanceRevealExpanded(true);
  }, [
    phase,
    attendanceCalculating,
    attendanceDetailsReady,
    initialPhase,
    mapReplayKey,
  ]);

  useEffect(() => {
    if (phase !== 2) {
      setAttendanceCalculating(false);
      return;
    }
    if (initialPhase >= 2 && mapReplayKey === 0) return;

    setAttendanceCalculating(true);
    setBarW(0);

    const revealTimer = window.setTimeout(() => {
      setAttendanceCalculating(false);
    }, ATTENDANCE_CALCULATING_MS);

    return () => window.clearTimeout(revealTimer);
  }, [phase, initialPhase, mapReplayKey]);

  useEffect(() => {
    if (!attendanceCalculating) {
      stopAttendanceCalculatingSound();
      return;
    }

    startAttendanceCalculatingSound();
    return () => stopAttendanceCalculatingSound();
  }, [attendanceCalculating]);

  const handleAttendanceSupportRevealed = useCallback(() => {
    if (phase !== 2 || attendanceCalculating) return;
    if (initialPhase >= 2 && mapReplayKey === 0) return;
    if (attendanceOutcomePlayedRef.current) return;

    stopAttendanceCalculatingSound();
    attendanceOutcomePlayedRef.current = true;

    if (eventsMetrics.inPersonAttended === 0) {
      playNoInPersonEventsAlertSound();
    } else {
      playInPersonEventsAchievementSound();
    }
  }, [
    phase,
    attendanceCalculating,
    initialPhase,
    mapReplayKey,
    eventsMetrics.inPersonAttended,
  ]);

  useEffect(() => {
    if (phase !== 2) {
      attendanceOutcomePlayedRef.current = false;
    }
  }, [phase]);

  useEffect(() => {
    if (phase !== 2 || attendanceCalculating) return;
    if (initialPhase >= 2 && mapReplayKey === 0) return;
    setBarW(0);
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - start) / EVENT_BAR_FILL_MS, 1);
      setBarW(Math.round((1 - Math.pow(1 - p, 3)) * attendanceTarget));
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, initialPhase, mapReplayKey, attendanceTarget, attendanceCalculating]);

  useEffect(() => {
    if (phase >= 1) setPopupMinimized(false);
  }, [phase]);

  useEffect(() => {
    if (phase !== 3) return;
    if (initialPhase >= 3 && mapReplayKey === 0) return;
    setHoursCount(0);
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - start) / EVENT_BAR_FILL_MS, 1);
      setHoursCount(Math.round((1 - Math.pow(1 - p, 3)) * webinarTarget));
      if (p < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, initialPhase, mapReplayKey, webinarTarget]);

  const handleGoToHoodWithTransition = () => {
    setLeavingForHood(true);
    setPopupMinimized(true);
    onGoToHood();
  };

  const handleRestartSequence = useCallback(() => {
    setArrivalStep(initialArrivalStep);
    setPopupMinimized(false);
    setAttendanceRevealExpanded(false);
    setExitingToArrival(false);
    setLeavingForHood(false);
    setHoursCount(0);
    setAttendanceCalculating(false);
    attendanceOutcomePlayedRef.current = false;
    if (initialPhase >= 2) {
      setPhase(2);
      setBarW(0);
      return;
    }
    setPhase(1);
    setBarW(0);
  }, [initialPhase, initialArrivalStep]);

  const handleNavBack = () => {
    playUiClickSound();
    if (phase === 3) {
      attendanceOutcomePlayedRef.current = false;
      setAttendanceRevealExpanded(false);
      setPhase(2);
      return;
    }
    if (phase === 2) {
      onGoBack();
    }
  };

  const handleWebinarNext = () => {
    if (phase !== 3 || !webinarDetailsReady || exitingToArrival) return;
    setExitingToArrival(true);
    setVisiblePopupPhase(null);
  };

  const handleAdvance = () => {
    if (phase === 2) {
      if (!attendanceDetailsReady || attendanceCalculating) return;
      playUiClickSound(() => {
        playWebinarAttendanceOutcomeSound(webinarTarget);
      });
      setAttendanceRevealExpanded(false);
      setPhase(3);
      return;
    }
    if (phase === 3) {
      if (!webinarDetailsReady || exitingToArrival) return;
      playUiClickSound();
      handleWebinarNext();
    }
  };

  const handleGpsPopupExitComplete = () => {
    if (!exitingToArrival) return;
    setExitingToArrival(false);
    setPhase(4);
    if (aapexAttended) {
      playAapexArrivalAlertSound();
      return;
    }
    setArrivalStep('rerouting');
    playAapex2026RerouteAlertSound();
  };

  const handleArrivalNavBack = () => {
    playUiClickSound();
    if (arrivalStep === 'rerouting') {
      if (!aapexAttended) {
        setPhase(3);
        setHoursCount(webinarTarget);
        return;
      }
      setArrivalStep('arrived');
      return;
    }
    handleRestartSequence();
  };

  const handleArrivalNavNext = () => {
    if (arrivalStep === 'arrived') {
      playUiClickSound(() => {
        playAapex2026RerouteAlertSound();
      });
      setArrivalStep('rerouting');
      return;
    }
    if (!allowLeaveToHood) return;
    playUiClickSound();
    handleGoToHoodWithTransition();
  };

  const webinarDetailsReady = hoursCount >= webinarTarget;
  const canAdvance =
    (phase === 2 && attendanceDetailsReady && !attendanceCalculating) ||
    (phase === 3 && webinarDetailsReady);
  const advanceLabel = gpsAdvanceLabel(phase);
  const popupRevealed = phase >= 2 && !exitingToArrival;
  const evtPct = attendanceCalculating ? 0 : attendanceTarget;
  const showArrivalOverlay = phase === 4 && !leavingForHood;
  const mapPlaybackPaused = showArrivalOverlay || exitingToArrival;
  const showAttendanceScreen =
    phase === 2 && popupRevealed && !popupMinimized && !exitingToArrival;
  const showNavControls = phase >= 1 && phase <= 4;
  const showMapControlTray =
    showNavControls && !leavingForHood && !popupMinimized;
  const showPopupStack = visiblePopupPhase === 3 && !popupMinimized;
  const stackedPopupPhases = showPopupStack
    ? getJourneyNavStackPhases(visiblePopupPhase)
    : [];
  const resolvePopupDetailsReady = (popupPhase: number) =>
    popupPhase === 2 ? attendanceDetailsReady : webinarDetailsReady;
  const uiMotion = uiSceneMotion ?? {
    initial: { opacity: 1 },
    animate: { opacity: 1 },
    exit: { opacity: 0 },
    transition: JOURNEY_SCENE_TRANSITION,
  };

  useEffect(() => {
    if (phase === 4) return;
    setArrivalStep(initialArrivalStep);
  }, [phase, initialArrivalStep]);

  const mapNavBridgeOwnerRef = useRef({});

  useEffect(() => {
    if (!registerDashboardNav) return;

    const mapCanBack = !leavingForHood && (showArrivalOverlay || phase >= 2);
    const mapCanNext =
      !leavingForHood &&
      (showArrivalOverlay
        ? arrivalStep === 'arrived' || (arrivalStep === 'rerouting' && allowLeaveToHood)
        : phase >= 2 && phase <= 3 && canAdvance);

    registerDashboardNav({
      back: () => {
        if (showArrivalOverlay) {
          handleArrivalNavBack();
          return;
        }
        handleNavBack();
      },
      next: () => {
        if (showArrivalOverlay) {
          handleArrivalNavNext();
          return;
        }
        handleAdvance();
      },
      canBack: mapCanBack,
      canNext: mapCanNext,
    }, mapNavBridgeOwnerRef.current);

    return () => registerDashboardNav(null, mapNavBridgeOwnerRef.current);
  }, [
    registerDashboardNav,
    leavingForHood,
    showArrivalOverlay,
    arrivalStep,
    allowLeaveToHood,
    phase,
    canAdvance,
    handleNavBack,
    handleAdvance,
    handleArrivalNavBack,
    handleArrivalNavNext,
  ]);

  return (
    <div
      className={[
        'journey-nav-stage-inner',
        showMapControlTray ? 'journey-nav-stage-inner--tray-visible' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="journey-nav-slide-bg" aria-hidden>
        <Suspense fallback={null}>
          <JourneyNavMapAnimation key={mapReplayKey} playbackPaused={mapPlaybackPaused} />
        </Suspense>
      </div>

      <JourneyNavDriverMarker />

      {showNavControls && <GpsUiControls />}

      <AnimatePresence>
        {showArrivalOverlay && (
          <JourneyNavArrivalOverlay
            key="journey-nav-arrival"
            step={arrivalStep}
            aapexExhibitor={eventsMetrics.aapexExhibitor}
          />
        )}
      </AnimatePresence>

      <motion.div
        className="journey-nav-ui"
        {...uiMotion}
        animate={{ opacity: leavingForHood ? 0 : 1 }}
        transition={{ duration: GPS_POPUP_EXIT_MS / 1000, ease: [0.4, 0, 0.2, 1] }}
      >
        {showNavControls && (
        <AnimatePresence mode="wait" initial={false} onExitComplete={handleGpsPopupExitComplete}>
          {showPopupStack && (
            <motion.div
              key="journey-nav-popup-row"
              className="journey-nav-popup-row journey-nav-popup-row--route-aligned"
              initial={false}
              exit={{ opacity: 0 }}
              transition={{ duration: GPS_POPUP_EXIT_MS / 1000, ease: [0.4, 0, 0.2, 1] }}
            >
              <button
                type="button"
                className="journey-nav-corner-nav__btn journey-nav-corner-nav__btn--back journey-nav-popup-row__nav-spacer"
                tabIndex={-1}
                aria-hidden
                disabled
              >
                back
              </button>
              <div className="journey-nav-popup-overlay">
                <LayoutGroup>
                  <div className="journey-nav-popup-stack">
                    <AnimatePresence mode="wait" initial={false}>
                      {stackedPopupPhases.map((popupPhase) => (
                        <motion.div
                          key={popupPhase}
                          className="gps-popup-stack__item"
                          layout={popupRevealed ? 'position' : false}
                          initial={
                            popupRevealed
                              ? popupPhase === 3
                                ? { opacity: 0, x: 0, y: -36, scale: 0.98 }
                                : { opacity: 0, x: 48, y: 0, scale: 0.96 }
                              : false
                          }
                          animate={
                            popupRevealed
                              ? { opacity: 1, x: 0, y: 0, scale: 1 }
                              : { opacity: 0, x: 0, y: 0, scale: 1 }
                          }
                          exit={
                            popupPhase === 3
                              ? { opacity: 0, y: -20, scale: 0.98 }
                              : { opacity: 0, x: 28, y: 0, scale: 0.94 }
                          }
                          transition={{
                            layout: {
                              duration: scalePlaybackS(0.48),
                              ease: [0.22, 1, 0.36, 1],
                            },
                            opacity: { duration: GPS_POPUP_EXIT_MS / 1000 },
                            x: {
                              duration: GPS_POPUP_EXIT_MS / 1000,
                              ease: [0.22, 1, 0.36, 1],
                            },
                            y: {
                              duration: popupPhase === 3 ? scalePlaybackS(0.48) : GPS_POPUP_EXIT_MS / 1000,
                              ease: [0.22, 1, 0.36, 1],
                            },
                            scale: {
                              duration: GPS_POPUP_EXIT_MS / 1000,
                              ease: [0.22, 1, 0.36, 1],
                            },
                          }}
                        >
                          <GpsPopupContent
                            phase={popupPhase}
                            isActive
                            dotCount={dotCount}
                            evtPct={evtPct}
                            barW={barW}
                            webinarHours={hoursCount}
                            detailsReady={resolvePopupDetailsReady(popupPhase)}
                            eventsMetrics={eventsMetrics}
                            onWebinarNext={handleWebinarNext}
                            webinarNextDisabled={!webinarDetailsReady}
                          />
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                </LayoutGroup>
              </div>
              <button
                type="button"
                className="journey-nav-corner-nav__btn journey-nav-corner-nav__btn--next journey-nav-popup-row__nav-spacer"
                tabIndex={-1}
                aria-hidden
                disabled
              >
                next
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        )}
        {showAttendanceScreen && (
          <GpsAttendanceBottomBar
            evtPct={evtPct}
            barW={barW}
            detailsReady={attendanceDetailsReady}
            calculating={attendanceCalculating}
            eventsMetrics={eventsMetrics}
            compact={attendanceBarCompact}
            showScreen
            onAttendanceSupportRevealed={handleAttendanceSupportRevealed}
          />
        )}
      </motion.div>

      {showMapControlTray && (
        <GpsMapControlTray
          eventsMetrics={eventsMetrics}
          onBack={showArrivalOverlay ? handleArrivalNavBack : handleNavBack}
          onNext={showArrivalOverlay ? handleArrivalNavNext : handleAdvance}
          nextLabel={showArrivalOverlay ? 'next' : advanceLabel}
          nextDisabled={
            showArrivalOverlay
              ? arrivalStep === 'rerouting' && !allowLeaveToHood
              : !canAdvance
          }
        />
      )}
    </div>
  );
}

// ── Unified GPS map (`?journeyLayout=combined`) ────────────────────────────────

type UnifiedNavItem = 'events' | 'webinar';

function JourneyNavAapexLabel({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      className="journey-nav-aapex-label"
      onClick={onOpen}
      aria-haspopup="dialog"
      aria-expanded={open}
    >
      <span className="journey-nav-aapex-label__copy">
        <span className="journey-nav-aapex-label__eyebrow">En route to</span>
        <span className="journey-nav-aapex-label__destination">AAPEX</span>
      </span>
      <svg className="journey-nav-aapex-label__chevron" viewBox="0 0 10 14" aria-hidden>
        <path d="M2 1.5 L8 7 L2 12.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

function GpsNavUnifiedSection({
  onGoToHood,
  onGoBack,
  eventsMetrics,
  registerDashboardNav,
  allowLeaveToHood = true,
}: {
  onGoToHood: () => void;
  onGoBack: () => void;
  eventsMetrics: EventsMetrics;
  registerDashboardNav?: RegisterDashboardNav;
  allowLeaveToHood?: boolean;
}) {
  const attendanceTarget = eventsMetrics.attendancePct;
  const webinarTarget = eventsMetrics.webinarCount;
  const aapexAttended = eventsMetrics.aapexAttended !== false;
  const closedArrivalStep: ArrivalStep = aapexAttended ? 'arrived' : 'rerouting';
  const reduceMotion = prefersReducedMotion();

  const [barW, setBarW] = useState(reduceMotion ? attendanceTarget : 0);
  const [hoursCount, setHoursCount] = useState(reduceMotion ? webinarTarget : 0);
  const [selected, setSelected] = useState<UnifiedNavItem | null>(null);
  const [arrivalOpen, setArrivalOpen] = useState(false);
  const [arrivalStep, setArrivalStep] = useState<ArrivalStep>(closedArrivalStep);
  const [leavingForHood, setLeavingForHood] = useState(false);

  useEffect(() => {
    if (reduceMotion) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min((now - start) / EVENT_BAR_FILL_MS, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setBarW(Math.round(eased * attendanceTarget));
      setHoursCount(Math.round(eased * webinarTarget));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduceMotion, attendanceTarget, webinarTarget]);

  const toggleItem = (item: UnifiedNavItem) => {
    playUiClickSound();
    setSelected((current) => (current === item ? null : item));
  };

  const openArrival = useCallback(() => {
    setSelected(null);
    setArrivalStep(closedArrivalStep);
    setArrivalOpen(true);
    if (aapexAttended) {
      playAapexArrivalAlertSound();
    } else {
      playAapex2026RerouteAlertSound();
    }
  }, [aapexAttended, closedArrivalStep]);

  const closeArrival = useCallback(() => {
    setArrivalOpen(false);
    setArrivalStep(closedArrivalStep);
  }, [closedArrivalStep]);

  const handleBack = useCallback(() => {
    playUiClickSound();
    if (arrivalOpen) {
      if (arrivalStep === 'rerouting' && aapexAttended) {
        setArrivalStep('arrived');
        return;
      }
      closeArrival();
      return;
    }
    onGoBack();
  }, [arrivalOpen, arrivalStep, aapexAttended, closeArrival, onGoBack]);

  const handleNext = useCallback(() => {
    if (arrivalOpen && arrivalStep === 'arrived') {
      playUiClickSound(() => playAapex2026RerouteAlertSound());
      setArrivalStep('rerouting');
      return;
    }
    if (arrivalOpen) {
      playUiClickSound();
      closeArrival();
      return;
    }
    if (!allowLeaveToHood || leavingForHood) return;
    playUiClickSound();
    setLeavingForHood(true);
    onGoToHood();
  }, [arrivalOpen, arrivalStep, closeArrival, allowLeaveToHood, leavingForHood, onGoToHood]);

  const canNext = arrivalOpen || (allowLeaveToHood && !leavingForHood);
  const mapNavBridgeOwnerRef = useRef({});

  useEffect(() => {
    if (!registerDashboardNav) return;
    registerDashboardNav(
      {
        back: handleBack,
        next: handleNext,
        canBack: !leavingForHood,
        canNext,
      },
      mapNavBridgeOwnerRef.current,
    );
    return () => registerDashboardNav(null, mapNavBridgeOwnerRef.current);
  }, [registerDashboardNav, handleBack, handleNext, leavingForHood, canNext]);

  const webinarCopy = getWebinarCopy(webinarTarget);
  const webinarExpanded = selected === 'webinar';
  const eventsExpanded = selected === 'events';

  return (
    <div className="journey-nav-stage-inner journey-nav-stage-inner--tray-visible journey-nav-stage-inner--unified">
      <div className="journey-nav-slide-bg" aria-hidden>
        <Suspense fallback={null}>
          <JourneyNavMapAnimation playbackPaused={arrivalOpen} />
        </Suspense>
      </div>

      <AnimatePresence>
        {arrivalOpen && (
          <JourneyNavArrivalOverlay
            key="journey-nav-arrival"
            step={arrivalStep}
            aapexExhibitor={eventsMetrics.aapexExhibitor}
            onClose={closeArrival}
          />
        )}
      </AnimatePresence>

      <motion.div
        className="journey-nav-ui journey-nav-ui--unified"
        animate={{ opacity: leavingForHood ? 0 : 1 }}
        transition={{ duration: GPS_POPUP_EXIT_MS / 1000, ease: [0.4, 0, 0.2, 1] }}
      >
        <div className="journey-nav-popup-row journey-nav-popup-row--route-aligned">
          <div className="journey-nav-popup-overlay">
            <div className="journey-nav-popup-stack">
              <div
                className={[
                  'gps-popup-stack__item',
                  'journey-nav-unified__item',
                  webinarExpanded ? 'journey-nav-unified__item--selected' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <GpsPopupContent
                  phase={3}
                  isActive
                  dotCount={1}
                  evtPct={attendanceTarget}
                  barW={barW}
                  webinarHours={hoursCount}
                  detailsReady={webinarExpanded}
                  eventsMetrics={eventsMetrics}
                />
                <button
                  type="button"
                  className="journey-nav-unified__hit"
                  onClick={() => toggleItem('webinar')}
                  aria-expanded={webinarExpanded}
                  aria-label={`${webinarCopy.subtitle}: ${webinarTarget} ${webinarTarget === 1 ? 'hour' : 'hours'}. ${webinarExpanded ? 'Hide' : 'Show'} details`}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="journey-nav-unified__center">
          <div className="journey-nav-unified__here">
            <JourneyNavDriverMarker />
            <JourneyNavAapexLabel open={arrivalOpen} onOpen={openArrival} />
          </div>
        </div>

        <div
          className={[
            'journey-nav-unified__item',
            'journey-nav-unified__item--events',
            eventsExpanded ? 'journey-nav-unified__item--selected' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <GpsAttendanceBottomBar
            evtPct={attendanceTarget}
            barW={barW}
            detailsReady
            eventsMetrics={eventsMetrics}
            compact={!eventsExpanded}
            showScreen
          />
          <button
            type="button"
            className="journey-nav-unified__hit"
            onClick={() => toggleItem('events')}
            aria-expanded={eventsExpanded}
            aria-label={`${attendanceTarget}% in-person event attendance. ${eventsExpanded ? 'Hide' : 'Show'} details`}
          />
        </div>
      </motion.div>

      <GpsMapControlTray
        eventsMetrics={eventsMetrics}
        onBack={handleBack}
        onNext={handleNext}
        nextDisabled={!canNext}
      />
    </div>
  );
}

function JourneySectionSubtitle({
  sectionIdx,
  subtitle,
}: {
  sectionIdx: number;
  subtitle: string;
}) {
  return (
    <header className="journey-layout__subtitle">
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={sectionIdx}
          className="journey-layout__subtitle-text"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: scalePlaybackS(0.25) }}
        >
          {subtitle}
        </motion.p>
      </AnimatePresence>
    </header>
  );
}

function JourneyGaugeChevron({
  direction,
  onClick,
  ariaLabel,
}: {
  direction: 'left' | 'right';
  onClick: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      className={`journey-gauge-chevron journey-gauge-chevron--${direction}`}
      onClick={onClick}
      aria-label={
        ariaLabel ?? (direction === 'left' ? 'previous section' : 'next section')
      }
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke={BRAND_PRIMARY}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        className="journey-gauge-chevron__icon"
        aria-hidden
      >
        <path d={direction === 'left' ? 'M15 19l-7-7 7-7' : 'M9 5l7 7-7 7'} />
      </svg>
    </button>
  );
}

function JourneyCounterMessagePanel({
  footerMessage,
  footerButton,
  isFirst,
  showNextLabel = false,
  hideCopy = false,
  centerContent,
  onBack,
  onNext,
  nextHref,
  nextAriaLabel,
}: {
  footerMessage?: string;
  footerButton?: { label: string; href: string };
  isFirst: boolean;
  /** Membership tenure (first counter slide): show NEXT label beside the right chevron. */
  showNextLabel?: boolean;
  /** Section-only embed: hide message text + CTA, keep Back/Next. */
  hideCopy?: boolean;
  /** Replaces the CTA / placeholder between Back and Next (e.g. section-embed counter). */
  centerContent?: ReactNode;
  onBack: () => void;
  onNext: () => void;
  /** Last counter slide in section embed: Next opens Drive in a new tab. */
  nextHref?: string;
  nextAriaLabel?: string;
}) {
  return (
    <div
      className={[
        'journey-counter-panel__headunit',
        'infotainment-headunit',
        hideCopy ? 'journey-counter-panel__headunit--nav-only' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <InfotainmentHeadunitFrame
        className="journey-counter-panel__frame"
        contentClassName="journey-counter-panel__frame-body"
      >
        {!hideCopy ? (
          <div className="journey-counter-panel__screen-well">
            <div className="journey-counter-panel__screen">
              <div className="journey-counter-panel__screen-glass" aria-hidden />
              {footerMessage ? (
                <p className="journey-counter-panel__message">{footerMessage}</p>
              ) : null}
            </div>
          </div>
        ) : null}
        <div
          className={[
            'journey-counter-panel__controls',
            showNextLabel ? 'journey-counter-panel__controls--with-next-label' : '',
            hideCopy ? 'journey-counter-panel__controls--nav-only' : '',
            centerContent ? 'journey-counter-panel__controls--with-stat' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <HeadunitChevronNavButton
            direction="left"
            onClick={onBack}
            disabled={isFirst}
            ariaLabel="Previous section"
          />
          {centerContent ? (
            <div className="journey-counter-panel__nav-stat-slot">{centerContent}</div>
          ) : !hideCopy && footerButton ? (
            <a
              className="journey-counter-panel__cta"
              href={footerButton.href}
              target="_blank"
              rel="noopener noreferrer"
            >
              {footerButton.label}
            </a>
          ) : (
            <span className="journey-counter-panel__cta-placeholder" aria-hidden />
          )}
          {showNextLabel ? (
            <div className="journey-counter-panel__controls-next">
              <span className="journey-counter-panel__next-label" aria-hidden>
                NEXT
              </span>
              <HeadunitChevronNavButton
                direction="right"
                onClick={onNext}
                href={nextHref}
                ariaLabel={nextAriaLabel ?? 'Next section'}
              />
            </div>
          ) : (
            <HeadunitChevronNavButton
              direction="right"
              onClick={onNext}
              href={nextHref}
              ariaLabel={nextAriaLabel ?? 'Next section'}
            />
          )}
        </div>
      </InfotainmentHeadunitFrame>
    </div>
  );
}

/** Animated count readout for section-embed nav (mirrors JourneyCounterGauge below-dial stat). */
function JourneyNavCounterReadout({
  target,
  label,
  animationKey,
}: {
  target: number;
  label: string;
  animationKey: string | number;
}) {
  const [gaugeValue, setGaugeValue] = useState(0);
  const countTarget = Math.max(target, 0);

  useEffect(() => {
    setGaugeValue(0);
    const controls = animate(0, countTarget, {
      duration: JOURNEY_GAUGE_DURATION_MS / 1000,
      ease: [0.22, 1.05, 0.36, 1],
      onUpdate: (latest) => setGaugeValue(latest),
    });
    return () => controls.stop();
  }, [countTarget, animationKey]);

  const countValue = Math.min(Math.round(gaugeValue), countTarget);
  const displayValue = target >= 1000 ? countValue.toLocaleString() : String(countValue);
  const titleCaseLabel = label.replace(/\b\w/g, (char) => char.toUpperCase());

  return (
    <p className="journey-speedometer-gauge__stat-below journey-counter-panel__nav-stat" aria-live="polite">
      <span className="journey-speedometer-gauge__stat-value">{displayValue}</span>
      <span className="journey-speedometer-gauge__stat-label">{titleCaseLabel}</span>
    </p>
  );
}

type CounterSection = Extract<JourneySection, { type: 'counter' }>;

/** Counter slides and the combined all-stats slide share the counter scene (vs. the GPS map). */
function isCounterSceneSection(section: JourneySection | null | undefined): boolean {
  return section?.type === 'counter' || section?.type === 'combined';
}

function JourneySectionCounterGauge({
  section,
  sectionIdx,
  communities,
  renderStatBelow,
  hideStatBelow,
  shellMaxWidth,
}: {
  section: CounterSection;
  sectionIdx: number;
  communities?: string[];
  renderStatBelow?: (stat: ReactNode) => ReactNode;
  hideStatBelow?: boolean;
  shellMaxWidth?: string;
}) {
  const sharedProps = {
    key: sectionIdx,
    target: section.target,
    label: section.label,
    labelLines: section.labelLines,
    animationKey: sectionIdx,
    duration: JOURNEY_GAUGE_DURATION_MS,
    readoutMode: 'below' as const,
    circleSize: '100%',
    counterDialBox: true,
    wideSemicircle: true,
    hideStatBelow,
    renderStatBelow,
    shellMaxWidth,
  };

  if (section.gaugeVariant === 'community-logo') {
    return (
      <CommunityLogoGauge
        communities={section.communities ?? communities}
        counterDialBox
      />
    );
  }

  return (
    <JourneyCounterGauge
      {...sharedProps}
      variant={section.gaugeVariant ?? 'speedometer'}
    />
  );
}

function JourneyCombinedTileGauge({
  item,
  communities,
}: {
  item: JourneyCombinedItem;
  communities?: string[];
}) {
  if (item.gaugeVariant === 'community-logo') {
    return (
      <>
        <CommunityLogoGauge communities={item.communities ?? communities} counterDialBox />
        <JourneyNavCounterReadout
          target={item.target}
          label={item.label}
          animationKey={item.id}
        />
      </>
    );
  }

  return (
    <JourneyCounterGauge
      target={item.target}
      label={item.label}
      labelLines={item.labelLines}
      animationKey={item.id}
      duration={JOURNEY_GAUGE_DURATION_MS}
      readoutMode="below"
      circleSize="100%"
      counterDialBox
      wideSemicircle
      variant={item.gaugeVariant ?? 'speedometer'}
    />
  );
}

/**
 * All four journey stats on one slide. Hover/focus previews an item's message on the
 * shared head-unit screen; click pins it and reveals that item's specific CTA next to
 * the general Invite Users CTA.
 */
function JourneyCombinedDashboard({
  section,
  communities,
  showNav,
  canBack,
  canNext,
  onBack,
  onNext,
}: {
  section: JourneyCombinedSection;
  communities?: string[];
  showNav: boolean;
  canBack: boolean;
  canNext: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  const [previewId, setPreviewId] = useState<JourneyCombinedItem['id'] | null>(null);
  const [selectedId, setSelectedId] = useState<JourneyCombinedItem['id'] | null>(null);
  const activeId = previewId ?? selectedId;
  const activeItem = section.items.find((item) => item.id === activeId) ?? null;
  const selectedItem = section.items.find((item) => item.id === selectedId) ?? null;
  const secondaryButton = selectedItem?.footerButton;

  const toggleSelected = (id: JourneyCombinedItem['id']) => {
    playUiClickSound();
    setSelectedId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="journey-combined">
      <div className="journey-combined__tiles" role="group" aria-label="Journey statistics">
        {section.items.map((item) => {
          const isSelected = item.id === selectedId;
          const isActive = item.id === activeId;
          return (
            <div
              key={item.id}
              className={[
                'journey-combined__tile',
                `journey-combined__tile--${item.id}`,
                isActive ? 'journey-combined__tile--active' : '',
                isSelected ? 'journey-combined__tile--selected' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onPointerEnter={() => setPreviewId(item.id)}
              onPointerLeave={() => setPreviewId(null)}
            >
              <h3 className="journey-combined__tile-title">{item.subtitle}</h3>
              <div
                className="journey-counter-panel__gauge journey-combined__gauge"
                aria-hidden
                {...{ inert: '' }}
              >
                <JourneyCombinedTileGauge item={item} communities={communities} />
              </div>
              <button
                type="button"
                className="journey-combined__tile-hit"
                aria-pressed={isSelected}
                aria-label={`${item.subtitle}: ${item.target.toLocaleString()} ${item.label}`}
                onFocus={() => setPreviewId(item.id)}
                onBlur={() => setPreviewId(null)}
                onClick={() => toggleSelected(item.id)}
              />
            </div>
          );
        })}
      </div>

      <div className="journey-combined__headunit infotainment-headunit">
        <InfotainmentHeadunitFrame
          className="journey-counter-panel__frame journey-combined__frame"
          contentClassName="journey-counter-panel__frame-body journey-combined__frame-body"
        >
          <div className="journey-counter-panel__screen-well journey-combined__screen-well">
            <div className="journey-counter-panel__screen journey-combined__screen" aria-live="polite">
              <div className="journey-counter-panel__screen-glass" aria-hidden />
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeItem?.id ?? 'default'}
                  className="journey-combined__screen-copy"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                >
                  <p className="journey-combined__screen-title">
                    {activeItem?.subtitle ?? section.subtitle}
                  </p>
                  <p className="journey-counter-panel__message journey-combined__message">
                    {activeItem?.footerMessage ?? section.defaultMessage}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
          <div className="journey-counter-panel__controls journey-combined__controls">
            {showNav ? (
              <HeadunitChevronNavButton
                direction="left"
                onClick={onBack}
                disabled={!canBack}
                ariaLabel="Previous section"
              />
            ) : null}
            <div className="journey-combined__ctas">
              <a
                className="journey-counter-panel__cta journey-combined__cta"
                href={section.primaryButton.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {section.primaryButton.label}
              </a>
              <AnimatePresence initial={false}>
                {secondaryButton ? (
                  <motion.a
                    key={selectedItem?.id}
                    className="journey-counter-panel__cta journey-combined__cta journey-combined__cta--secondary"
                    href={secondaryButton.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.92 }}
                    transition={{ duration: 0.18 }}
                  >
                    {secondaryButton.label}
                  </motion.a>
                ) : null}
              </AnimatePresence>
            </div>
            {showNav ? (
              <HeadunitChevronNavButton
                direction="right"
                onClick={onNext}
                disabled={!canNext}
                ariaLabel="Next section"
              />
            ) : null}
          </div>
        </InfotainmentHeadunitFrame>
      </div>
    </div>
  );
}

// ── Your Journey content (rendered inside dashboard body area) ─────────────────
function YourJourney({
  onSectionChange,
  onGoToHood,
  initialSectionIdx = 0,
  initialGpsPhase = 1,
  journeySections,
  eventsMetrics,
  communities,
  registerDashboardNav,
  allowLeaveToHood = true,
  hideCounterCopy = false,
  fullReportHref,
  reportYear,
}: {
  onSectionChange?: (idx: number) => void;
  onGoToHood: () => void;
  initialSectionIdx?: number;
  initialGpsPhase?: number;
  journeySections: JourneySection[];
  eventsMetrics: EventsMetrics;
  communities?: string[];
  registerDashboardNav?: RegisterDashboardNav;
  allowLeaveToHood?: boolean;
  /** Section-only journey embed: hide message/CTA on counter slides. */
  hideCounterCopy?: boolean;
  /** Link for “See Full Report” under gauges (section-only journey). */
  fullReportHref?: string;
  reportYear?: number;
}) {
  const [sectionIdx, setSectionIdx] = useState(initialSectionIdx);
  const isCounterMobile = useIsCounterMobile();
  /** Section-only embeds stay two-column (plate + under-plate CTA) even under 640px HubSpot widths. */
  const useMobileCounterLayout = isCounterMobile && !hideCounterCopy;
  const counterNavBridgeOwnerRef = useRef({});

  const changeSectionIdx = useCallback(
    (updater: number | ((prev: number) => number)) => {
      setSectionIdx((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        onSectionChange?.(next);
        return next;
      });
    },
    [onSectionChange],
  );

  const section = journeySections[sectionIdx];
  const isFirst = sectionIdx === 0;
  const isLast = sectionIdx >= journeySections.length - 1;
  const counterSection = section.type === 'counter' ? section : null;
  const exitToDriveHref = hideCounterCopy && isLast ? DRIVE_PAGE_URL : undefined;
  /** Section embed (and mobile embed stack): put count readout in Back/Next, not under the dial. */
  const showNavCounterStat =
    hideCounterCopy &&
    counterSection != null &&
    counterSection.gaugeVariant !== 'community-logo';
  const navCounterCenter =
    showNavCounterStat && counterSection ? (
      <JourneyNavCounterReadout
        key={sectionIdx}
        target={counterSection.target}
        label={counterSection.label}
        animationKey={sectionIdx}
      />
    ) : undefined;
  const sectionEmbedGaugeMaxWidth =
    hideCounterCopy && !useMobileCounterLayout ? JOURNEY_GAUGE_SECTION_EMBED_WIDE_SIZE : undefined;
  const underPlateFullReport =
    fullReportHref && hideCounterCopy && !useMobileCounterLayout ? (
      <a
        className="journey-counter-panel__full-report journey-counter-panel__full-report--under-plate"
        href={fullReportHref}
        target="_blank"
        rel="noopener noreferrer"
      >
        See Full Report
      </a>
    ) : null;

  const goToPrevJourneySection = useCallback(() => {
    const prevIdx = sectionIdx - 1;
    if (prevIdx < 0) return;

    const prevSection = journeySections[prevIdx];
    playUiClickSound(() => {
      playJourneySlideOutcomeSound(prevSection);
    });
    changeSectionIdx(prevIdx);
  }, [sectionIdx, journeySections, changeSectionIdx]);

  const goToNextJourneySection = useCallback(() => {
    if (hideCounterCopy && sectionIdx >= journeySections.length - 1) {
      playUiClickSound();
      return;
    }

    const nextIdx = sectionIdx + 1;
    if (nextIdx >= journeySections.length) return;

    const nextSection = journeySections[nextIdx];
    // Section-only journey embed never enters the GPS/map slide.
    if (hideCounterCopy && nextSection.type === 'nav') return;

    playUiClickSound(() => {
      playJourneySlideOutcomeSound(nextSection);
    });
    changeSectionIdx(nextIdx);
  }, [sectionIdx, journeySections, changeSectionIdx, hideCounterCopy]);

  useEffect(() => {
    if (!registerDashboardNav || !isCounterSceneSection(section)) return;

    registerDashboardNav({
      back: goToPrevJourneySection,
      next: goToNextJourneySection,
      canBack: sectionIdx > 0,
      // Keep Next enabled on last embed counter so it can open Drive.
      canNext: hideCounterCopy || sectionIdx < journeySections.length - 1,
    }, counterNavBridgeOwnerRef.current);

    return () => registerDashboardNav(null, counterNavBridgeOwnerRef.current);
  }, [
    registerDashboardNav,
    section.type,
    sectionIdx,
    journeySections.length,
    goToPrevJourneySection,
    goToNextJourneySection,
    hideCounterCopy,
  ]);

  const sectionEmbedDesktopNav =
    hideCounterCopy && !useMobileCounterLayout && section.type === 'counter' ? (
      <div className="journey-counter-panel__desktop-nav journey-counter-panel__desktop-nav--with-stat">
        <JourneyCounterMessagePanel
          hideCopy
          centerContent={navCounterCenter}
          isFirst={isFirst}
          showNextLabel={false}
          onBack={goToPrevJourneySection}
          onNext={goToNextJourneySection}
          nextHref={exitToDriveHref}
          nextAriaLabel={exitToDriveHref ? 'Open full report on Drive' : undefined}
        />
      </div>
    ) : null;

  // Counter ↔ map: pure horizontal carousel (mirror of map → committee exit).
  const counterSceneMotion = {
    initial: { opacity: 1, x: '100%', y: 0 },
    animate: { opacity: 1, x: 0, y: 0 },
    exit: { opacity: 1, x: '100%', y: 0 },
    transition: JOURNEY_SCENE_SLIDE_TRANSITION,
  };
  const mapSceneMotion = {
    initial: { opacity: 1, x: '-100%', y: 0 },
    animate: { opacity: 1, x: 0, y: 0 },
    exit: { opacity: 1, x: '-100%', y: 0 },
    transition: JOURNEY_SCENE_SLIDE_TRANSITION,
  };

  const counterGaugeColumn =
    section.type === 'counter' ? (
      useMobileCounterLayout ? (
        <>
          <JourneySectionSubtitle sectionIdx={sectionIdx} subtitle={section.subtitle} />
          <div className="journey-counter-panel__mobile-detail">
            <JourneyCounterMessagePanel
              footerMessage={section.footerMessage}
              footerButton={section.footerButton}
              hideCopy={hideCounterCopy}
              centerContent={navCounterCenter}
              isFirst={isFirst}
              showNextLabel={isFirst && !hideCounterCopy}
              onBack={goToPrevJourneySection}
              onNext={goToNextJourneySection}
              nextHref={exitToDriveHref}
              nextAriaLabel={exitToDriveHref ? 'Open full report on Drive' : undefined}
            />
          </div>
          <JourneySectionCounterGauge
            section={section}
            sectionIdx={sectionIdx}
            communities={communities}
            hideStatBelow={showNavCounterStat}
          />
          {fullReportHref ? (
            <a
              className="journey-counter-panel__full-report"
              href={fullReportHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              See Full Report
            </a>
          ) : null}
        </>
      ) : (
        <>
          <JourneySectionSubtitle sectionIdx={sectionIdx} subtitle={section.subtitle} />
          <JourneySectionCounterGauge
            section={section}
            sectionIdx={sectionIdx}
            communities={communities}
            hideStatBelow={showNavCounterStat}
            shellMaxWidth={sectionEmbedGaugeMaxWidth}
          />
          {/* Section embed: nav lives as a body grid sibling (shared bottom row with See Full Report). */}
          {hideCounterCopy ? null : fullReportHref ? (
            <a
              className="journey-counter-panel__full-report"
              href={fullReportHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              See Full Report
            </a>
          ) : null}
        </>
      )
    ) : null;

  return (
    <div className="journey-scene-stage">
      <AnimatePresence mode="sync" initial={false}>
      {section.type === 'nav' ? (
      <motion.div
        key="journey-nav"
        layout={false}
        className="journey-layout journey-layout--nav journey-scene-layer"
        {...mapSceneMotion}
      >
        <main className="journey-layout__main journey-layout__main--nav">
          <div className="journey-layout__nav-stage">
            {section.unified ? (
            <GpsNavUnifiedSection
              key={`${sectionIdx}-unified`}
              eventsMetrics={eventsMetrics}
              onGoToHood={onGoToHood}
              onGoBack={goToPrevJourneySection}
              allowLeaveToHood={allowLeaveToHood}
              registerDashboardNav={registerDashboardNav}
            />
            ) : (
            <GpsNavSection
              key={`${sectionIdx}-${initialGpsPhase}`}
              initialPhase={initialGpsPhase}
              eventsMetrics={eventsMetrics}
              onGoToHood={onGoToHood}
              onGoBack={goToPrevJourneySection}
              allowLeaveToHood={allowLeaveToHood}
              registerDashboardNav={registerDashboardNav}
              uiSceneMotion={{
                initial: { opacity: 1 },
                animate: { opacity: 1 },
                exit: { opacity: 1 },
                transition: JOURNEY_SCENE_TRANSITION,
              }}
            />
            )}
          </div>
        </main>
      </motion.div>
      ) : section.type === 'combined' ? (
      <motion.div
        key="journey-combined"
        layout={false}
        className={[
          'journey-layout',
          'journey-layout--counter',
          'journey-layout--combined',
          'journey-scene-layer',
          hideCounterCopy ? 'journey-layout--combined-embed' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        {...counterSceneMotion}
      >
        <main className="journey-layout__main journey-layout__main--counter journey-layout__main--combined">
          <JourneyCombinedDashboard
            section={section}
            communities={communities}
            showNav={!hideCounterCopy}
            canBack={!isFirst}
            canNext={!isLast}
            onBack={goToPrevJourneySection}
            onNext={goToNextJourneySection}
          />
        </main>
      </motion.div>
      ) : (
    <motion.div
      key="journey-counter"
      layout={false}
      className={[
        'journey-layout',
        'journey-layout--counter',
        'journey-scene-layer',
        useMobileCounterLayout ? 'journey-layout--counter-mobile' : '',
        hideCounterCopy ? 'journey-layout--counter-section-embed' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      {...counterSceneMotion}
    >
      <main className="journey-layout__main journey-layout__main--counter">
        <div
          className={[
            'journey-counter-panel',
            hideCounterCopy ? 'journey-counter-panel--section-embed' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          <div
            className={[
              'journey-counter-panel__body',
              hideCounterCopy ? 'journey-counter-panel__body--with-plate' : '',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {hideCounterCopy && reportYear != null ? (
              <aside className="journey-counter-panel__plate" aria-label="Driven By You">
                <LicensePlate reportYear={reportYear} />
              </aside>
            ) : null}
            <section className="journey-counter-panel__gauge" aria-label="Journey statistic">
              {counterGaugeColumn}
            </section>
            {underPlateFullReport}
            {sectionEmbedDesktopNav}
            {!useMobileCounterLayout && !hideCounterCopy ? (
              <section
                className="journey-counter-panel__aside"
                aria-label="Journey message"
              >
                <JourneyCounterMessagePanel
                  footerMessage={section.footerMessage}
                  footerButton={section.footerButton}
                  hideCopy={false}
                  isFirst={isFirst}
                  showNextLabel={isFirst}
                  onBack={goToPrevJourneySection}
                  onNext={goToNextJourneySection}
                />
              </section>
            ) : null}
          </div>
        </div>
      </main>
    </motion.div>
      )}
    </AnimatePresence>
    </div>
  );
}

// ── Dashboard panel ────────────────────────────────────────────────────────────
function DashboardPanel({
  currentSlide,
  onBack,
  onNext,
  onStart,
  report,
  journeySections,
  isJourney = false,
  isHood = false,
  isLanding = false,
  hoodPhase = 'standards',
  hoodSession = 0,
  onHoodPhaseChange,
  onGoToHood,
  hoodEntryPhase = null,
  hoodNavTransition = null,
  onDashboardExitComplete,
  onHoodPanelRiseComplete,
  onHoodPanelFallComplete,
  onHoodNavTransitionMidpoint,
  onHoodNavTransitionComplete,
  onRequestStandardsToTireTransition,
  onRequestTireToStandardsTransition,
  onFinishTireSequence,
  onBackToJourney,
  journeyInitialSectionIdx,
  journeyInitialGpsPhase,
  onExitJourneyToIntro,
  onJourneyMapExit,
  onPanelRef,
  allowLeaveToHood = true,
  hideJourneyCounterCopy = false,
  journeyFullReportHref,
  hideTopNav = false,
}: {
  currentSlide: number | null;
  onBack: () => void;
  onNext: () => void;
  onStart: () => void;
  report: WrappedReport;
  journeySections: JourneySection[];
  isJourney?: boolean;
  isHood?: boolean;
  isLanding?: boolean;
  hoodPhase?: HoodPhase;
  hoodSession?: number;
  onHoodPhaseChange: (phase: HoodPhase) => void;
  onGoToHood: () => void;
  hoodEntryPhase?: HoodEntryPhase | null;
  hoodNavTransition?: HoodNavTransition | null;
  onDashboardExitComplete?: () => void;
  onHoodPanelRiseComplete?: () => void;
  onHoodPanelFallComplete?: () => void;
  onHoodNavTransitionMidpoint?: () => void;
  onHoodNavTransitionComplete?: () => void;
  onRequestStandardsToTireTransition?: () => void;
  onRequestTireToStandardsTransition?: () => void;
  onFinishTireSequence?: () => void;
  onBackToJourney?: () => void;
  journeyInitialSectionIdx?: number;
  journeyInitialGpsPhase?: number;
  onExitJourneyToIntro?: () => void;
  /** Fired when the user backs from the map into a counter slide (clears end-of-journey GPS resume). */
  onJourneyMapExit?: () => void;
  onPanelRef?: (node: HTMLDivElement | null) => void;
  allowLeaveToHood?: boolean;
  hideJourneyCounterCopy?: boolean;
  journeyFullReportHref?: string;
  /** Section-only journey embed: hide PRNDL + top signal arrows. */
  hideTopNav?: boolean;
}) {
  const isFirstSlide = isLanding || currentSlide === 0;
  const showPreJourney = isLanding || (!isJourney && currentSlide !== null);
  const preJourneyPhase = isLanding ? 'landing' : 'intro';
  const [journeySectionIdx, setJourneySectionIdx] = useState(journeyInitialSectionIdx ?? 0);
  useEffect(() => {
    if (!isJourney) return;
    setJourneySectionIdx(journeyInitialSectionIdx ?? 0);
  }, [isJourney, journeyInitialSectionIdx, journeyInitialGpsPhase]);
  const journeySection = isJourney ? journeySections[journeySectionIdx] : null;
  const isMapScene = journeySection?.type === 'nav';
  const isCounterScene = isCounterSceneSection(journeySection);
  const usesPanelArch = !isHood;
  const showDashboardChrome = !isHood;
  const isDashboardExiting =
    (hoodEntryPhase === 'sliding-dashboard' || hoodEntryPhase === 'fading-to-black') &&
    !isHood;
  const isHoodPanelRising = isHood && hoodEntryPhase === 'hood-panel-rising';
  const isHoodPanelFalling = isHood && hoodEntryPhase === 'hood-panel-falling';
  const skipPanelEnterAnimation =
    isLanding ||
    showPreJourney ||
    usesPanelArch ||
    isHoodPanelRising ||
    (isHood && !isHoodPanelRising);
  const panelRef = useRef<HTMLDivElement>(null);
  const assignPanelRef = useCallback(
    (node: HTMLDivElement | null) => {
      panelRef.current = node;
      onPanelRef?.(node);
    },
    [onPanelRef],
  );
  useDashboardVentMetrics(panelRef, false);
  const [mapPanelHeight, setMapPanelHeight] = useState(JOURNEY_MAP_PANEL_MAX_HEIGHT);
  const journeySceneSlideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mapEntryDispatchedRef = useRef(false);
  const [isJourneySceneSliding, setIsJourneySceneSliding] = useState(false);
  const journeyPanelActive = isJourney && (isCounterScene || isMapScene);
  const journeyPanelHeight = journeyPanelActive ? mapPanelHeight : undefined;
  const journeyNavBridgeRef = useRef<DashboardPanelNavBridge | null>(null);
  const journeyNavOwnerRef = useRef<object | null>(null);
  const [journeyNavCaps, setJourneyNavCaps] = useState({ canBack: false, canNext: false });

  const registerJourneyNav = useCallback((bridge: DashboardPanelNavBridge | null, owner: object) => {
    if (bridge === null) {
      if (journeyNavOwnerRef.current !== owner) return;
      journeyNavOwnerRef.current = null;
    } else {
      journeyNavOwnerRef.current = owner;
    }
    journeyNavBridgeRef.current = bridge;
    setJourneyNavCaps({
      canBack: bridge?.canBack ?? false,
      canNext: bridge?.canNext ?? false,
    });
  }, []);

  const canExitJourneyToIntro =
    isJourney &&
    journeySectionIdx === 0 &&
    isCounterSceneSection(journeySections[0]) &&
    Boolean(onExitJourneyToIntro);

  const handlePanelBack = useCallback(() => {
    if (isJourney) {
      if (canExitJourneyToIntro) {
        onExitJourneyToIntro?.();
        return;
      }
      const bridge = journeyNavBridgeRef.current;
      if (bridge?.canBack) {
        bridge.back();
      }
      return;
    }
    onBack();
  }, [isJourney, canExitJourneyToIntro, onExitJourneyToIntro, onBack]);

  const handlePanelNext = useCallback(() => {
    if (isJourney) {
      const bridge = journeyNavBridgeRef.current;
      if (bridge?.canNext) {
        bridge.next();
      }
      return;
    }
    onNext();
  }, [isJourney, onNext]);

  const panelBackDisabled = isJourney
    ? !journeyNavCaps.canBack && !canExitJourneyToIntro
    : isFirstSlide;
  const panelNextDisabled = isJourney ? !journeyNavCaps.canNext : isLanding;

  const measureMapPanelHeight = useCallback(() => {
    const panel = panelRef.current;
    const container = panel?.parentElement;
    if (!container) return JOURNEY_MAP_PANEL_MAX_HEIGHT;
    const available = container.clientHeight - 10;
    const root = panel?.closest('.driving-view-root');
    const landingHeight = root
      ? Number.parseFloat(getComputedStyle(root).getPropertyValue('--landing-dashboard-height'))
      : Number.NaN;
    const isSectionOnlyJourney = root?.classList.contains('driving-view-root--section-only-journey');
    if (isSectionOnlyJourney) {
      const embedHeight = Number.isFinite(landingHeight) ? landingHeight : 300;
      return Math.min(embedHeight, Math.max(container.clientHeight, embedHeight));
    }
    const isMobileLayout = window.matchMedia('(max-width: 640px)').matches;

    if (isMobileLayout) {
      const mobileMax = Number.isFinite(landingHeight)
        ? landingHeight + 120
        : JOURNEY_MAP_PANEL_MAX_HEIGHT;
      return Math.min(mobileMax, available);
    }

    return Math.min(JOURNEY_MAP_PANEL_MAX_HEIGHT, available);
  }, []);

  const beginJourneySceneSlide = useCallback(() => {
    setMapPanelHeight(measureMapPanelHeight());
    setIsJourneySceneSliding(true);
    if (journeySceneSlideTimerRef.current) {
      window.clearTimeout(journeySceneSlideTimerRef.current);
    }
    journeySceneSlideTimerRef.current = window.setTimeout(() => {
      journeySceneSlideTimerRef.current = null;
      setIsJourneySceneSliding(false);
    }, JOURNEY_SCENE_SLIDE_MS);
  }, [measureMapPanelHeight]);

  const dispatchMapEnterComplete = useCallback(() => {
    window.dispatchEvent(new CustomEvent(JOURNEY_NAV_MAP_ENTER_EVENT));
  }, []);

  const handleJourneySectionChange = useCallback(
    (idx: number) => {
      const prev = journeySectionIdx;
      const enteringMap =
        journeySections[idx]?.type === 'nav' &&
        isCounterSceneSection(journeySections[prev]) &&
        prev !== idx;
      const exitingMap =
        isCounterSceneSection(journeySections[idx]) &&
        journeySections[prev]?.type === 'nav' &&
        prev !== idx;
      if (enteringMap || exitingMap) {
        beginJourneySceneSlide();
      }
      if (enteringMap) {
        mapEntryDispatchedRef.current = true;
        requestAnimationFrame(() => {
          dispatchMapEnterComplete();
        });
      } else if (exitingMap) {
        mapEntryDispatchedRef.current = false;
        onJourneyMapExit?.();
      }
      setJourneySectionIdx(idx);
    },
    [journeySectionIdx, beginJourneySceneSlide, journeySections, dispatchMapEnterComplete, onJourneyMapExit],
  );

  useEffect(
    () => () => {
      if (journeySceneSlideTimerRef.current) {
        window.clearTimeout(journeySceneSlideTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!isMapScene || isJourneySceneSliding || mapEntryDispatchedRef.current) return;
    dispatchMapEnterComplete();
  }, [dispatchMapEnterComplete, isMapScene, isJourneySceneSliding]);
  const panelAnimate = isDashboardExiting
    ? { y: '115%', opacity: 1 }
    : isHoodPanelFalling
      ? { y: '115%', opacity: 1 }
    : isHoodPanelRising
      ? { y: 0, opacity: 1 }
      : { y: 0, opacity: 1 };
  const panelTransition = isDashboardExiting
    ? {
        y: { duration: HOOD_ENTRY_DASHBOARD_EXIT_MS, ease: [0.45, 0, 0.75, 1] as const },
      }
    : isHoodPanelFalling
      ? {
          y: { duration: HOOD_ENTRY_PANEL_RISE_MS, ease: [0.4, 0, 0.2, 1] as const },
        }
    : isHoodPanelRising
      ? {
          y: { duration: HOOD_ENTRY_PANEL_RISE_MS, ease: [0.4, 0, 0.2, 1] as const },
        }
      : {
          y: {
            duration: skipPanelEnterAnimation ? 0 : 0.55,
            ease: JOURNEY_SCENE_TRANSITION.ease,
          },
          opacity: {
            duration: skipPanelEnterAnimation ? 0 : 0.55,
            ease: JOURNEY_SCENE_TRANSITION.ease,
          },
        };
  const panelHeightStyle =
    journeyPanelActive && journeyPanelHeight != null
      ? ({ height: `${journeyPanelHeight}px` } as const)
      : undefined;
  const dashboardExitingRef = useRef(false);
  const hoodPanelRisingRef = useRef(false);
  const hoodPanelFallingRef = useRef(false);
  useEffect(() => {
    dashboardExitingRef.current = isDashboardExiting;
  }, [isDashboardExiting]);
  useEffect(() => {
    hoodPanelRisingRef.current = isHoodPanelRising;
  }, [isHoodPanelRising]);
  useEffect(() => {
    hoodPanelFallingRef.current = isHoodPanelFalling;
  }, [isHoodPanelFalling]);

  useEffect(() => {
    if (isJourney) return;
    if (journeySceneSlideTimerRef.current) {
      window.clearTimeout(journeySceneSlideTimerRef.current);
      journeySceneSlideTimerRef.current = null;
    }
    setIsJourneySceneSliding(false);
    mapEntryDispatchedRef.current = false;
    setMapPanelHeight(JOURNEY_MAP_PANEL_MAX_HEIGHT);
    const node = panelRef.current;
    if (node) node.style.removeProperty('height');
  }, [isJourney]);

  useLayoutEffect(() => {
    if (!isJourney) return;
    const panel = panelRef.current;
    const container = panel?.parentElement;
    if (!container) return;

    const updateMapHeight = () => {
      setMapPanelHeight(measureMapPanelHeight());
    };

    updateMapHeight();
    const observer = new ResizeObserver(updateMapHeight);
    observer.observe(container);
    const counterBody = panel.querySelector('.journey-counter-panel__body');
    if (counterBody instanceof HTMLElement) {
      observer.observe(counterBody);
    }
    const controls = panel.querySelector('.journey-counter-panel__controls');
    if (controls instanceof HTMLElement) {
      observer.observe(controls);
    }
    return () => observer.disconnect();
  }, [isJourney, isMapScene, isCounterScene, measureMapPanelHeight]);

  useEffect(() => {
    const resetJourneySlide = () => {
      if (journeySceneSlideTimerRef.current) {
        window.clearTimeout(journeySceneSlideTimerRef.current);
        journeySceneSlideTimerRef.current = null;
      }
      setIsJourneySceneSliding(false);
      if (isJourney) {
        setMapPanelHeight(measureMapPanelHeight());
      }
    };

    window.addEventListener('resize', resetJourneySlide);
    return () => window.removeEventListener('resize', resetJourneySlide);
  }, [isJourney, isMapScene, isCounterScene, measureMapPanelHeight]);

  return (
    <motion.div
      ref={assignPanelRef}
      layout={false}
      style={panelHeightStyle}
      className={[
        'dashboard-panel',
        isLanding ? 'dashboard-panel--landing' : '',
        showPreJourney ? 'dashboard-panel--pre-journey' : '',
        usesPanelArch ? 'dashboard-panel--arch' : '',
        isHood ? 'dashboard-panel--hood' : '',
        journeyPanelActive ? 'dashboard-panel--journey-scene' : '',
        isCounterScene && journeyPanelActive ? 'dashboard-panel--journey-counter' : '',
        isJourneySceneSliding ? 'dashboard-panel--journey-scene-transition' : '',
        isDashboardExiting ? 'dashboard-panel--exiting' : '',
        isHoodPanelRising ? 'dashboard-panel--hood-rising' : '',
        isHoodPanelFalling ? 'dashboard-panel--exiting' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      initial={
        isHoodPanelRising
          ? { y: '100%', opacity: 1 }
          : isHoodPanelFalling
            ? { y: 0, opacity: 1 }
            : skipPanelEnterAnimation
              ? { y: 0, opacity: 1 }
              : { y: '100%', opacity: 0 }
      }
      animate={panelAnimate}
      transition={panelTransition}
      onAnimationComplete={() => {
        if (dashboardExitingRef.current) {
          dashboardExitingRef.current = false;
          onDashboardExitComplete?.();
          return;
        }
        if (hoodPanelRisingRef.current) {
          hoodPanelRisingRef.current = false;
          onHoodPanelRiseComplete?.();
          return;
        }
        if (hoodPanelFallingRef.current) {
          hoodPanelFallingRef.current = false;
          onHoodPanelFallComplete?.();
        }
      }}
    >
      {isHood ? (
        <div
          className={
            hoodPhase === 'standards'
              ? 'dashboard-hood-bg'
              : `dashboard-hood-bg dashboard-hood-bg--${hoodPhase}`
          }
        >
          <DashboardHoodArch
            key={hoodSession}
            phase={hoodPhase}
            report={report}
            onPhaseChange={onHoodPhaseChange}
            onFinishTireSequence={onFinishTireSequence}
            onBackToJourney={onBackToJourney}
            hoodNavTransition={hoodNavTransition}
            onNavTransitionMidpoint={onHoodNavTransitionMidpoint}
            onNavTransitionComplete={onHoodNavTransitionComplete}
            onRequestStandardsToTireTransition={onRequestStandardsToTireTransition}
            onRequestTireToStandardsTransition={onRequestTireToStandardsTransition}
          />
        </div>
      ) : (
        <DashboardPanelArch />
      )}

      {/* Wide decorative side panels — outside the 900px content shell */}
      {showDashboardChrome && (
        <div className="dashboard-wide-decor" aria-hidden>
          <DashboardWideDecor />
        </div>
      )}

      {/* Nav + body — centered primary content (max 900px) */}
      {showDashboardChrome && (
        <div
          className={[
            'dashboard-content-shell',
            hideTopNav ? 'dashboard-content-shell--no-top-nav' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {!hideTopNav ? (
            <div className="dashboard-panel__nav" style={{ top: NAV_TOP }}>
              <div className="dashboard-panel__nav-cluster">
                <button
                  type="button"
                  className="dashboard-panel__signal dashboard-panel__signal--left"
                  onClick={handlePanelBack}
                  disabled={panelBackDisabled}
                  aria-label="previous"
                >
                  <svg viewBox="0 0 640 640" fill={BRAND_PRIMARY} aria-hidden>
                    <path d={ARROW_PATH} />
                  </svg>
                </button>

                <DashboardPrndl activeGear={isLanding ? 'P' : 'D'} />

                <button
                  type="button"
                  className="dashboard-panel__signal dashboard-panel__signal--right"
                  onClick={handlePanelNext}
                  disabled={panelNextDisabled}
                  aria-label="next"
                >
                  <svg viewBox="0 0 640 640" fill={BRAND_PRIMARY} aria-hidden>
                    <path d={ARROW_PATH} />
                  </svg>
                </button>
              </div>
            </div>
          ) : null}

          {/* Body area — hidden on hood (grey arch only) */}
          {!isHood && (
            <div
              className={[
                'dashboard-panel__body',
                isLanding ? 'dashboard-body--landing' : '',
                showPreJourney ? 'dashboard-body--pre-journey' : '',
                isJourney ? 'dashboard-body--journey dashboard-body--journey-scene' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={
                isCounterScene || isMapScene
                  ? undefined
                  : {
                      position: 'absolute',
                      top: TEXT_TOP,
                      left: 0,
                      right: 0,
                      bottom: showPreJourney ? '8%' : isJourney ? '14%' : '26%',
                      overflow: isMapScene || showPreJourney ? 'visible' : 'hidden',
                    }
              }
            >
              <AnimatePresence mode="wait">
                {isJourney ? (
                  <motion.div
                    key="journey-body"
                    className="dashboard-panel__stage dashboard-panel__stage--journey"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.45, ease: [0.4, 0, 0.2, 1] }}
                  >
                    <YourJourney
                      key={`journey-${journeyInitialSectionIdx ?? 0}-${journeyInitialGpsPhase ?? 1}`}
                      onSectionChange={handleJourneySectionChange}
                      onGoToHood={onGoToHood}
                      allowLeaveToHood={allowLeaveToHood}
                      hideCounterCopy={hideJourneyCounterCopy}
                      fullReportHref={journeyFullReportHref}
                      reportYear={report.reportYear}
                      initialSectionIdx={journeyInitialSectionIdx}
                      initialGpsPhase={journeyInitialGpsPhase}
                      journeySections={journeySections}
                      eventsMetrics={report.events}
                      communities={report.journey.communities}
                      registerDashboardNav={registerJourneyNav}
                    />
                  </motion.div>
                ) : showPreJourney ? (
                  <motion.div
                    key="pre-journey-body"
                    className="dashboard-panel__stage dashboard-panel__stage--pre-journey"
                    initial={{ opacity: 1 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
                  >
                    <PreJourneyStage
                      phase={preJourneyPhase}
                      currentSlide={currentSlide ?? 0}
                      onStart={onStart}
                      onBack={onBack}
                      onNext={onNext}
                      companyName={report.company.name}
                      memberDisplayName={undefined}
                    />
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          )}
        </div>
      )}

    </motion.div>
  );
}

// ── Main DrivingView ──────────────────────────────────────────────────────────
function useBackdropLayoutEpoch(
  rootRef: React.RefObject<HTMLDivElement | null>,
  panelRef: React.RefObject<HTMLDivElement | null>,
  enabled: boolean,
  pinToDashboard: boolean,
  panelMounted: boolean,
  isMobileViewport: boolean,
): number {
  const [layoutEpoch, setLayoutEpoch] = useState(0);
  const lastSignatureRef = useRef('');

  useLayoutEffect(() => {
    const root = rootRef.current;

    if (!enabled) {
      root?.style.removeProperty('--driving-measured-backdrop-bottom');
      lastSignatureRef.current = '';
      setLayoutEpoch(0);
      return;
    }

    if (pinToDashboard && isMobileViewport) {
      root?.style.setProperty(
        '--driving-measured-backdrop-bottom',
        `${estimateMobileBackdropBottomPx()}px`,
      );
    } else if (!pinToDashboard) {
      root?.style.removeProperty('--driving-measured-backdrop-bottom');
    }

    let rafId = 0;

    const measure = () => {
      const rootEl = rootRef.current;
      if (!rootEl) return;

      const rootRect = rootEl.getBoundingClientRect();
      const backdrop = rootEl.querySelector('.driving-view-backdrop');
      const lottie = rootEl.querySelector('.driving-view-backdrop__lottie');
      const panel = panelRef.current;
      const backdropRect = backdrop?.getBoundingClientRect();
      const lottieRect = lottie?.getBoundingClientRect();

      if (pinToDashboard && panel) {
        const measuredBottom = Math.max(
          DRIVING_FOOTER_HEIGHT_PX,
          rootRect.bottom - panel.getBoundingClientRect().top,
        );
        rootEl.style.setProperty(
          '--driving-measured-backdrop-bottom',
          `${measuredBottom}px`,
        );
      }

      const signature = [
        Math.round(rootRect.width),
        Math.round(rootRect.height),
        backdropRect ? Math.round(backdropRect.width) : 0,
        backdropRect ? Math.round(backdropRect.height) : 0,
        lottieRect ? Math.round(lottieRect.width) : 0,
        lottieRect ? Math.round(lottieRect.height) : 0,
        panel ? Math.round(panel.getBoundingClientRect().top) : 0,
        pinToDashboard ? rootEl.style.getPropertyValue('--driving-measured-backdrop-bottom') : '',
      ].join('|');

      if (signature === lastSignatureRef.current) return;
      lastSignatureRef.current = signature;
      setLayoutEpoch((epoch) => epoch + 1);
    };

    const scheduleMeasure = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        measure();
      });
    };

    measure();

    const observer = new ResizeObserver(scheduleMeasure);
    if (root) observer.observe(root);

    const backdrop = root?.querySelector('.driving-view-backdrop');
    if (backdrop instanceof Element) observer.observe(backdrop);

    const lottie = root?.querySelector('.driving-view-backdrop__lottie');
    if (lottie instanceof Element) observer.observe(lottie);

    const panel = panelRef.current;
    if (panel) observer.observe(panel);

    window.addEventListener('resize', scheduleMeasure);
    window.visualViewport?.addEventListener('resize', scheduleMeasure);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
      window.visualViewport?.removeEventListener('resize', scheduleMeasure);
      root?.style.removeProperty('--driving-measured-backdrop-bottom');
    };
  }, [enabled, pinToDashboard, panelMounted, isMobileViewport, rootRef, panelRef]);

  return layoutEpoch;
}

export function DrivingView({
  report,
  embedded = false,
}: {
  report: WrappedReport;
  embedded?: boolean;
}) {
  const { sectionOnly, section: embedSection, journeyLayout } = getEmbedConfig();
  const allJourneySections = buildJourneySections(report, journeyLayout);
  /** The combined layout rolls all intro copy on one screen. */
  const introSlideCount = journeyLayout === 'combined' ? 1 : DRIVING_SLIDE_COUNT;
  const journeySections =
    sectionOnly && embedSection === 'journey'
      ? allJourneySections.filter((section) => section.type !== 'nav')
      : allJourneySections;
  const journeyNavSectionIndex = allJourneySections.length - 1;
  const [currentSlide, setCurrentSlide] = useState<number | null>(null);
  const [currentScreen, setCurrentScreen] = useState<Screen | null>(() => {
    if (!sectionOnly || !embedSection) return null;
    if (embedSection === 'diagnostics') return 'diagnostics';
    if (embedSection === 'journey') return 'journey';
    return 'hood';
  });
  const [journeyResumeSectionIdx, setJourneyResumeSectionIdx] = useState<number | undefined>();
  const [journeyResumeGpsPhase, setJourneyResumeGpsPhase] = useState<number | undefined>();
  const [hoodPhase, setHoodPhase] = useState<HoodPhase>(() =>
    sectionOnly && embedSection === 'tires' ? getInitialTirePhase(report) : 'standards',
  );
  const [hoodSession, setHoodSession] = useState(0);
  const [isStarted, setIsStarted] = useState(() => sectionOnly);
  const [diagnosticsStage, setDiagnosticsStage] = useState<
    'full' | 'transition' | 'final'
  >('full');
  const [hoodEntryPhase, setHoodEntryPhase] = useState<HoodEntryPhase | null>(null);
  const [hoodNavTransition, setHoodNavTransition] = useState<HoodNavTransition | null>(null);
  const [skyRunId, setSkyRunId] = useState(0);
  const [dashboardEpoch, setDashboardEpoch] = useState(0);
  const pendingCheckpointRef = useRef<NavCheckpoint | null>(null);
  const hoodNavBusyRef = useRef(false);
  const hoodCrossNavCooldownUntilRef = useRef(0);
  const lastTirePhaseRef = useRef<TirePhase>(getInitialTirePhase(report));
  const drivingRootRef = useRef<HTMLDivElement>(null);
  const dashboardPanelRef = useRef<HTMLDivElement | null>(null);
  const carStartAudioRef = useRef<HTMLAudioElement | null>(null);
  const [dashboardPanelMounted, setDashboardPanelMounted] = useState(false);
  const assignDashboardPanelRef = useCallback((node: HTMLDivElement | null) => {
    dashboardPanelRef.current = node;
    const mounted = !!node;
    setDashboardPanelMounted((prev) => (prev === mounted ? prev : mounted));
  }, []);

  const canLeaveLockedSection = useCallback(
    (target: EmbedSection | NavCheckpoint) => {
      if (!sectionOnly || !embedSection) return true;
      return target === embedSection;
    },
    [sectionOnly, embedSection],
  );

  const enterSectionOnlyCheckpoint = useCallback(
    (section: EmbedSection) => {
      setIsStarted(true);
      setCurrentSlide(null);
      setDiagnosticsStage('full');
      setHoodEntryPhase(null);
      setHoodNavTransition(null);
      pendingCheckpointRef.current = null;
      if (section === 'journey') {
        setJourneyResumeSectionIdx(0);
        setJourneyResumeGpsPhase(1);
        setHoodPhase('standards');
        setCurrentScreen('journey');
        return;
      }
      if (section === 'hood') {
        setJourneyResumeSectionIdx(undefined);
        setJourneyResumeGpsPhase(undefined);
        setHoodPhase('standards');
        setHoodSession((n) => n + 1);
        setCurrentScreen('hood');
        return;
      }
      if (section === 'tires') {
        const initialTirePhase = getInitialTirePhase(report);
        lastTirePhaseRef.current = initialTirePhase;
        setJourneyResumeSectionIdx(undefined);
        setJourneyResumeGpsPhase(undefined);
        setHoodPhase(initialTirePhase);
        setHoodSession((n) => n + 1);
        setCurrentScreen('hood');
        return;
      }
      setJourneyResumeSectionIdx(undefined);
      setJourneyResumeGpsPhase(undefined);
      setHoodPhase('standards');
      setCurrentScreen('diagnostics');
    },
    [report],
  );

  const screenOrder = NAV_ITEMS.map((n) => n.id);
  const activeNav = getActiveNavCheckpoint(currentScreen, hoodPhase);
  const currentIdx = activeNav ? screenOrder.indexOf(activeNav) : -1;

  const resetJourneyToStartForNav = useCallback(() => {
    setJourneyResumeSectionIdx(0);
    setJourneyResumeGpsPhase(1);
  }, []);

  const resetTiresToStartForNav = useCallback(() => {
    const initialTirePhase = getInitialTirePhase(report);
    lastTirePhaseRef.current = initialTirePhase;
    setHoodPhase(initialTirePhase);
    setHoodSession((n) => n + 1);
    setHoodNavTransition(null);
    setHoodEntryPhase(null);
    setCurrentScreen('hood');
  }, [report]);

  const canStartHoodCrossNav = useCallback(() => {
    return Date.now() >= hoodCrossNavCooldownUntilRef.current;
  }, []);

  const markHoodCrossNavCooldown = useCallback(() => {
    hoodCrossNavCooldownUntilRef.current = Date.now() + 500;
  }, []);

  const markHoodNavBusy = useCallback(() => {
    hoodNavBusyRef.current = true;
  }, []);

  useEffect(() => {
    if (hoodNavTransition == null && hoodEntryPhase == null) {
      hoodNavBusyRef.current = false;
    }
  }, [hoodNavTransition, hoodEntryPhase]);

  const saveJourneyResumeForNav = useCallback(() => {
    setJourneyResumeSectionIdx(journeyNavSectionIndex);
    setJourneyResumeGpsPhase(JOURNEY_END_GPS_PHASE);
  }, [journeyNavSectionIndex]);

  useEffect(() => {
    if (isTirePhase(hoodPhase)) {
      lastTirePhaseRef.current = hoodPhase;
    }
  }, [hoodPhase]);

  const skyProgress = useMotionValue(0);

  const nightSkyOp = useTransform(skyProgress, [0, 0.7], [1, 0]);
  const starOp = useTransform(skyProgress, [0, 0.45], [1, 0]);
  const dawnWarmOp = useTransform(skyProgress, [0.1, 0.45, 0.75], [0, 0.65, 0]);
  const daySkyOp = useTransform(skyProgress, [0, 1], [0, 1]);
  const daySkyBrightOp = useTransform(skyProgress, [0.78, 1], [0, 0.55]);
  const sunOpacity = useTransform(skyProgress, [0, 0.14, 1], [0, 1, 1]);
  const sunYPx = useTransform(skyProgress, [0, 1], [SUN_RISE_BOTTOM_Y, SUN_RISE_TOP_Y]);
  const horizonGlowOp = useTransform(skyProgress, [0.12, 0.55, 1], [0, 1, 0.35]);

  useEffect(() => {
    if (skyRunId === 0) return;
    if (prefersReducedMotion()) {
      skyProgress.set(1);
      return;
    }
    skyProgress.set(0);
    const controls = animate(skyProgress, 1, SKY_SUNRISE_ANIMATION);
    return () => controls.stop();
  }, [skyRunId, skyProgress]);

  useEffect(() => {
    if (currentScreen === 'journey') {
      skyProgress.set(1);
    }
  }, [currentScreen, skyProgress]);

  const playCarStartSound = useCallback(() => {
    if (isAppAudioMuted()) return;
    if (!carStartAudioRef.current) {
      carStartAudioRef.current = new Audio(carStartSound);
    }
    const audio = carStartAudioRef.current;
    audio.currentTime = CAR_START_TRIM_S;
    playAppAudio(audio);
  }, []);

  const handleRestart = () => {
    if (sectionOnly && embedSection) {
      enterSectionOnlyCheckpoint(embedSection);
      setDashboardEpoch((epoch) => epoch + 1);
      if (embedSection === 'journey') {
        skyProgress.set(1);
      } else {
        skyProgress.set(0);
      }
      return;
    }
    setIsStarted(false);
    setCurrentSlide(null);
    setCurrentScreen(null);
    setDiagnosticsStage('full');
    setJourneyResumeSectionIdx(undefined);
    setJourneyResumeGpsPhase(undefined);
    setHoodEntryPhase(null);
    setHoodNavTransition(null);
    setHoodPhase('standards');
    lastTirePhaseRef.current = getInitialTirePhase(report);
    pendingCheckpointRef.current = null;
    setHoodSession((n) => n + 1);
    setDashboardEpoch((epoch) => epoch + 1);
    skyProgress.set(0);
  };

  const handleSkip = () => {
    playUiClickSound();
    trackAnalyticsEventOnce('intro_skipped', reportToAnalyticsContext(report));
    trackAnalyticsEventOnce(
      'checkpoint_reached',
      reportToAnalyticsContext(report),
      { checkpoint: 'journey' },
      'checkpoint:journey',
    );
    setCurrentSlide(null);
    setCurrentScreen('journey');
    skyProgress.set(1);
  };

  const handleSlideBack = () => {
    if (currentSlide !== null && currentSlide > 0) {
      playUiClickSound();
      setCurrentSlide(currentSlide - 1);
    }
  };

  const handleSlideNext = () => {
    if (currentSlide === null) return;
    const isEnteringJourney = currentSlide >= introSlideCount - 1;

    if (isEnteringJourney) {
      playUiClickSound();
      skyProgress.set(1);
      trackAnalyticsEventOnce(
        'checkpoint_reached',
        reportToAnalyticsContext(report),
        { checkpoint: 'journey' },
        'checkpoint:journey',
      );
      setCurrentSlide(null);
      setCurrentScreen('journey');
      return;
    }

    playUiClickSound();
    setCurrentSlide(currentSlide + 1);
  };

  const enterHoodScreen = () => {
    if (!isStarted) setIsStarted(true);
    setCurrentSlide(null);
    setJourneyResumeSectionIdx(undefined);
    setJourneyResumeGpsPhase(undefined);
    setHoodPhase('standards');
    setCurrentScreen((prev) => {
      if (prev !== 'hood') {
        setHoodSession((n) => n + 1);
      }
      return 'hood';
    });
  };

  const goToCheckpoint = (checkpoint: NavCheckpoint) => {
    if (!canLeaveLockedSection(checkpoint)) return;
    if (currentScreen === 'hood') {
      stopHoodStandardsDataProcessingBeep();
    }
    if (checkpoint === activeNav) {
      if (checkpoint === 'journey') {
        resetJourneyToStartForNav();
      }
      return;
    }

    const onHood = currentScreen === 'hood';
    const onStandards = onHood && hoodPhase === 'standards';
    const onTires = onHood && isTirePhase(hoodPhase);
    const hoodTransitionActive =
      hoodNavBusyRef.current || hoodNavTransition != null || hoodEntryPhase != null;

    if (hoodTransitionActive && !(onHood && (checkpoint === 'journey' || checkpoint === 'diagnostics'))) {
      return;
    }

    const leavingHoodForMainSection =
      onHood && (checkpoint === 'journey' || checkpoint === 'diagnostics');
    const hoodEntryBlocksNavigation =
      hoodEntryPhase === 'sliding-dashboard' || hoodEntryPhase === 'fading-to-black';

    if (
      hoodTransitionActive &&
      leavingHoodForMainSection &&
      !hoodEntryBlocksNavigation
    ) {
      if (hoodEntryPhase === 'hood-panel-falling') {
        return;
      }
      if (!isStarted) setIsStarted(true);
      setCurrentSlide(null);
      markHoodCrossNavCooldown();
      markHoodNavBusy();
      setHoodNavTransition(null);
      setHoodPhase('standards');
      pendingCheckpointRef.current = checkpoint;
      setHoodEntryPhase('hood-panel-falling');
      return;
    }

    if (hoodTransitionActive) {
      return;
    }

    if (!isStarted) setIsStarted(true);
    setCurrentSlide(null);

    if (onTires && checkpoint === 'hood') {
      if (!canStartHoodCrossNav()) {
        return;
      }
      markHoodNavBusy();
      setHoodNavTransition('tire-to-standards');
      markHoodCrossNavCooldown();
      return;
    }
    if (onStandards && checkpoint === 'tires') {
      if (!canStartHoodCrossNav()) {
        return;
      }
      lastTirePhaseRef.current = getInitialTirePhase(report);
      markHoodNavBusy();
      setHoodNavTransition('standards-to-tire');
      markHoodCrossNavCooldown();
      return;
    }
    if (onHood && (checkpoint === 'journey' || checkpoint === 'diagnostics')) {
      pendingCheckpointRef.current = checkpoint;
      markHoodNavBusy();
      setHoodEntryPhase('hood-panel-falling');
      return;
    }

    if (checkpoint === 'journey') {
      if (onHood) {
        pendingCheckpointRef.current = 'journey';
        markHoodNavBusy();
        setHoodEntryPhase('hood-panel-falling');
        return;
      }
      resetJourneyToStartForNav();
      setCurrentScreen('journey');
      return;
    }
    if (checkpoint === 'hood') {
      setJourneyResumeSectionIdx(undefined);
      setJourneyResumeGpsPhase(undefined);
      if (currentScreen === 'journey') {
        handleGoToHood();
      } else {
        enterHoodScreen();
        markHoodNavBusy();
        setHoodEntryPhase('hood-panel-rising');
      }
      return;
    }
    if (checkpoint === 'tires') {
      if (onHood && isTirePhase(hoodPhase)) {
        return;
      }
      setJourneyResumeSectionIdx(undefined);
      setJourneyResumeGpsPhase(undefined);
      const initialTirePhase = getInitialTirePhase(report);
      lastTirePhaseRef.current = initialTirePhase;
      if (currentScreen === 'journey') {
        pendingCheckpointRef.current = 'tires';
        markHoodNavBusy();
        setHoodEntryPhase('sliding-dashboard');
        return;
      }
      setHoodPhase(initialTirePhase);
      if (currentScreen !== 'hood') {
        setHoodSession((n) => n + 1);
      }
      setCurrentScreen('hood');
      if (!onHood) {
        markHoodNavBusy();
        setHoodEntryPhase('hood-panel-rising');
      }
      return;
    }
    setDiagnosticsStage('full');
    setCurrentScreen('diagnostics');
  };

  const beginDiagnosticsFromTires = useCallback(() => {
    if (!canLeaveLockedSection('diagnostics')) return;
    if (!isStarted) setIsStarted(true);
    setCurrentSlide(null);
    setCurrentScreen('diagnostics');
    setDiagnosticsStage('transition');
  }, [canLeaveLockedSection, isStarted]);

  useEffect(() => {
    if (diagnosticsStage !== 'transition') return;
    const timer = window.setTimeout(
      () => setDiagnosticsStage('full'),
      DIAGNOSTICS_TRANSITION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [diagnosticsStage]);

  const goToPrev = () => {
    if (sectionOnly) return;
    if (currentIdx > 0) goToCheckpoint(screenOrder[currentIdx - 1]);
  };

  const goToNext = () => {
    if (sectionOnly) return;
    if (currentIdx < screenOrder.length - 1) goToCheckpoint(screenOrder[currentIdx + 1]);
  };

  const handleDashboardExitComplete = useCallback(() => {
    markHoodNavBusy();
    setHoodEntryPhase('fading-to-black');
  }, [markHoodNavBusy]);

  const handleBackdropFadeComplete = useCallback(() => {
    const pending = pendingCheckpointRef.current;
    pendingCheckpointRef.current = null;
    if (pending === 'tires') {
      if (!isStarted) setIsStarted(true);
      setCurrentSlide(null);
      setJourneyResumeSectionIdx(undefined);
      setJourneyResumeGpsPhase(undefined);
      const initialTirePhase = getInitialTirePhase(report);
      lastTirePhaseRef.current = initialTirePhase;
      setHoodPhase(initialTirePhase);
      setHoodSession((n) => n + 1);
      setCurrentScreen('hood');
    } else {
      enterHoodScreen();
    }
    markHoodNavBusy();
    setHoodEntryPhase('hood-panel-rising');
  }, [markHoodNavBusy, report]);

  const handleHoodPanelRiseComplete = useCallback(() => {
    setHoodEntryPhase(null);
  }, []);

  const handleHoodPanelFallComplete = useCallback(() => {
    const pending = pendingCheckpointRef.current;
    pendingCheckpointRef.current = null;
    setHoodEntryPhase(null);
    if (pending === 'journey') {
      resetJourneyToStartForNav();
      setCurrentScreen('journey');
      return;
    }
    if (pending === 'diagnostics') {
      setDiagnosticsStage('full');
      setCurrentScreen('diagnostics');
    }
  }, [resetJourneyToStartForNav]);

  const handleHoodNavTransitionMidpoint = useCallback(() => {
    if (hoodNavTransition === 'tire-to-standards') {
      setHoodPhase('standards');
      return;
    }
    if (hoodNavTransition === 'standards-to-tire') {
      const initialTirePhase = getInitialTirePhase(report);
      lastTirePhaseRef.current = initialTirePhase;
      setHoodPhase(initialTirePhase);
    }
  }, [hoodNavTransition, report]);

  const handleHoodNavTransitionComplete = useCallback(() => {
    markHoodCrossNavCooldown();
    setHoodNavTransition(null);
  }, [markHoodCrossNavCooldown]);

  const beginStandardsToTireTransition = useCallback(() => {
    if (!canLeaveLockedSection('tires')) return;
    if (hoodNavBusyRef.current || hoodEntryPhase || hoodNavTransition) return;
    lastTirePhaseRef.current = getInitialTirePhase(report);
    markHoodNavBusy();
    setHoodNavTransition('standards-to-tire');
  }, [
    canLeaveLockedSection,
    hoodEntryPhase,
    hoodNavTransition,
    markHoodNavBusy,
    report,
  ]);

  const beginTireToStandardsTransition = useCallback(() => {
    if (!canLeaveLockedSection('hood')) return;
    if (hoodNavBusyRef.current || hoodEntryPhase || hoodNavTransition) return;
    markHoodNavBusy();
    setHoodNavTransition('tire-to-standards');
  }, [canLeaveLockedSection, hoodEntryPhase, hoodNavTransition, markHoodNavBusy]);

  const handleGoToHood = useCallback(() => {
    if (!canLeaveLockedSection('hood')) return;
    markHoodNavBusy();
    setHoodEntryPhase('sliding-dashboard');
  }, [canLeaveLockedSection, markHoodNavBusy]);

  const handleBackToJourneyEnd = useCallback(() => {
    if (!canLeaveLockedSection('journey')) return;
    saveJourneyResumeForNav();
    setCurrentScreen('journey');
  }, [canLeaveLockedSection, saveJourneyResumeForNav]);

  const handleJourneyMapExit = useCallback(() => {
    setJourneyResumeGpsPhase(undefined);
  }, []);

  const handleExitJourneyToIntro = useCallback(() => {
    if (sectionOnly) return;
    playUiClickSound();
    setCurrentScreen(null);
    setCurrentSlide(introSlideCount - 1);
  }, [sectionOnly, introSlideCount]);

  const handleStart = useCallback(() => {
    if (sectionOnly && embedSection) {
      enterSectionOnlyCheckpoint(embedSection);
      return;
    }
    primeUiClickSoundSession();
    playCarStartSound();
    trackAnalyticsEvent('session_started', reportToAnalyticsContext(report));
    setIsStarted(true);
    setCurrentSlide(0);
    setSkyRunId((n) => n + 1);
  }, [
    embedSection,
    enterSectionOnlyCheckpoint,
    playCarStartSound,
    report,
    sectionOnly,
  ]);

  useEffect(() => {
    if (!isStarted) return;
    const company = reportToAnalyticsContext(report);
    if (currentScreen === 'journey') {
      trackAnalyticsEventOnce(
        'checkpoint_reached',
        company,
        { checkpoint: 'journey' },
        'checkpoint:journey',
      );
      return;
    }
    if (currentScreen === 'diagnostics') {
      trackAnalyticsEventOnce(
        'checkpoint_reached',
        company,
        { checkpoint: 'diagnostics' },
        'checkpoint:diagnostics',
      );
      return;
    }
    if (currentScreen === 'hood') {
      if (isTirePhase(hoodPhase)) {
        trackAnalyticsEventOnce(
          'checkpoint_reached',
          company,
          { checkpoint: 'tires' },
          'checkpoint:tires',
        );
      } else {
        trackAnalyticsEventOnce(
          'checkpoint_reached',
          company,
          { checkpoint: 'hood' },
          'checkpoint:hood',
        );
      }
    }
  }, [isStarted, currentScreen, hoodPhase, report]);

  const isHoodScreen = currentScreen === 'hood';
  const isDiagnosticsScreen = currentScreen === 'diagnostics';
  const isDiagnosticsFlow =
    isDiagnosticsScreen &&
    (diagnosticsStage === 'transition' || diagnosticsStage === 'final');
  const showLandingBackdrop = !isStarted;
  const isBackdropFadingToBlack = hoodEntryPhase === 'fading-to-black';
  const hideJourneyDrivingScene = sectionOnly && embedSection === 'journey';
  const hideJourneyCounterCopy = hideJourneyDrivingScene;
  const journeyFullReportHref = hideJourneyCounterCopy ? DRIVE_PAGE_URL : undefined;
  const showDrivingFooter = !isDiagnosticsFlow && !hideJourneyDrivingScene;
  const showDrivingBackdrop =
    isStarted &&
    !isHoodScreen &&
    !isDiagnosticsScreen &&
    !isDiagnosticsFlow &&
    !hideJourneyDrivingScene;
  const showSkyAndRoad =
    showLandingBackdrop || showDrivingBackdrop || isBackdropFadingToBlack;

  const useFixedDrivingBand = showSkyAndRoad;
  const isDrivingBackdropExiting =
    hoodEntryPhase === 'sliding-dashboard' || hoodEntryPhase === 'fading-to-black';
  const showDashboardPanel =
    !isDiagnosticsFlow &&
    (!isStarted || currentSlide !== null || currentScreen === 'journey' || currentScreen === 'hood');
  const isMobileViewport = useMobileViewport();
  const pinBackdropToDashboard =
    useFixedDrivingBand &&
    showDrivingBackdrop &&
    showDashboardPanel &&
    (currentScreen === 'journey' || isMobileViewport);
  const showRoadLottie = showDrivingBackdrop;
  const reducedMotion = usePrefersReducedMotion();
  const backdropLayoutEpoch = useBackdropLayoutEpoch(
    drivingRootRef,
    dashboardPanelRef,
    showRoadLottie || showSkyAndRoad,
    pinBackdropToDashboard,
    dashboardPanelMounted,
    isMobileViewport,
  );
  const roadLottiePreserveAspectRatio = 'xMidYMax slice';
  const showFooterNav = isStarted && diagnosticsStage === 'full' && !sectionOnly;
  const footerNavLocked = hoodNavTransition != null || hoodEntryPhase != null;
  const allowLeaveToHood = canLeaveLockedSection('hood');
  const standardsToTireTransition = canLeaveLockedSection('tires')
    ? beginStandardsToTireTransition
    : undefined;
  const tireToStandardsTransition = canLeaveLockedSection('hood')
    ? beginTireToStandardsTransition
    : undefined;
  const finishTireSequence = canLeaveLockedSection('diagnostics')
    ? beginDiagnosticsFromTires
    : undefined;
  const backToJourney = canLeaveLockedSection('journey')
    ? handleBackToJourneyEnd
    : undefined;
  const pinnedBackdropStyle =
    pinBackdropToDashboard && isMobileViewport
      ? ({
          '--driving-measured-backdrop-bottom': `${estimateMobileBackdropBottomPx()}px`,
        } as React.CSSProperties)
      : undefined;

  return (
    <div
      ref={drivingRootRef}
      style={pinnedBackdropStyle}
      className={[
        'driving-view-root relative w-full h-full overflow-hidden bg-black',
        useFixedDrivingBand ? 'driving-view-root--driving-band' : '',
        pinBackdropToDashboard ? 'driving-view-root--backdrop-pinned' : '',
        currentScreen === 'journey' ? 'driving-view-root--journey' : '',
        hideJourneyDrivingScene ? 'driving-view-root--section-only-journey' : '',
        journeyLayout === 'combined' ? 'driving-view-root--journey-combined' : '',
        embedded ? 'driving-view-root--embedded' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >

      {/* ── Driving scene Lottie — fixed band; dashboard covers at constant scale ── */}
      {showSkyAndRoad && (
        <motion.div
          className={[
            'driving-view-backdrop',
            showDrivingBackdrop ? 'driving-view-backdrop--sequence' : '',
            isDrivingBackdropExiting ? 'driving-view-backdrop--exiting' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={{ zIndex: 2, pointerEvents: 'none' }}
          initial={false}
          animate={isDrivingBackdropExiting ? { y: '-115%' } : { y: 0 }}
          transition={
            isDrivingBackdropExiting
              ? {
                  y: {
                    duration: HOOD_ENTRY_DASHBOARD_EXIT_MS,
                    ease: [0.45, 0, 0.75, 1] as const,
                  },
                }
              : { duration: 0 }
          }
          aria-hidden
        >
          <div className="driving-view-backdrop__scene">
            <div className="driving-view-backdrop__compositor">
              <div className="driving-view-sky">
                <motion.div
                  className="driving-view-sky__layer driving-view-sky__layer--night"
                  style={{ opacity: nightSkyOp }}
                />
                <motion.div className="driving-view-sky__layer driving-view-sky__stars" style={{ opacity: starOp }}>
                  {STARS.map((s, i) => (
                    <div
                      key={i}
                      className="driving-view-sky__star"
                      style={{
                        left: s.x,
                        top: s.y,
                        width: s.size,
                        height: s.size,
                        opacity: s.opacity,
                      }}
                    />
                  ))}
                </motion.div>
                <motion.div
                  className="driving-view-sky__layer driving-view-sky__layer--dawn"
                  style={{ opacity: dawnWarmOp }}
                />
                <motion.div
                  className="driving-view-sky__layer driving-view-sky__layer--day"
                  style={{ opacity: daySkyOp }}
                />
                <motion.div
                  className="driving-view-sky__layer driving-view-sky__layer--day-bright"
                  style={{ opacity: daySkyBrightOp }}
                />
                <motion.div
                  className="driving-view-sky__horizon-glow"
                  style={{ opacity: horizonGlowOp }}
                />
                <motion.div
                  className="driving-view-sky__sun"
                  style={{
                    y: sunYPx,
                    opacity: sunOpacity,
                  }}
                />
              </div>
              {showRoadLottie && (
                <>
                  <LazyLottie
                    loadAnimation={loadDrivingAnimation}
                    active={showRoadLottie}
                    loop
                    autoplay
                    playbackSpeed={DRIVING_LOTTIE_PLAYBACK_SPEED}
                    className="driving-view-backdrop__lottie-cutout"
                    style={{ width: '100%' }}
                    layoutEpoch={backdropLayoutEpoch}
                    rendererSettings={{ preserveAspectRatio: roadLottiePreserveAspectRatio }}
                  />
                  <LazyLottie
                    loadAnimation={loadDrivingAnimation}
                    active={showRoadLottie}
                    loop
                    autoplay
                    playbackSpeed={DRIVING_LOTTIE_PLAYBACK_SPEED}
                    className="driving-view-backdrop__lottie"
                    style={{ width: '100%' }}
                    layoutEpoch={backdropLayoutEpoch}
                    rendererSettings={{ preserveAspectRatio: roadLottiePreserveAspectRatio }}
                  />
                </>
              )}
            </div>
          </div>
        </motion.div>
      )}

      {isBackdropFadingToBlack && (
        <motion.div
          className="absolute inset-0 bg-black"
          style={{ zIndex: 4, pointerEvents: 'none' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: HOOD_BACKDROP_FADE_MS, ease: [0.4, 0, 0.2, 1] }}
          onAnimationComplete={handleBackdropFadeComplete}
          aria-hidden
        />
      )}

      {reducedMotion && !sectionOnly && (
        <div className="driving-view-reduced-motion-notice" role="status">
          You have Reduced Motion turned on so animations are paused
        </div>
      )}

      {/* ── Footer ── */}
      {showDrivingFooter && (
      <div className="driving-view-footer">
        <button
          type="button"
          onClick={handleRestart}
          className="driving-view-footer__restart"
        >
          <svg className="driving-view-footer__restart-power" viewBox="0 0 640 640" fill="currentColor" aria-hidden>
            <path d="M352 64C352 46.3 337.7 32 320 32C302.3 32 288 46.3 288 64L288 320C288 337.7 302.3 352 320 352C337.7 352 352 337.7 352 320L352 64zM210.3 162.4C224.8 152.3 228.3 132.3 218.2 117.8C208.1 103.3 188.1 99.8 173.6 109.9C107.4 156.1 64 233 64 320C64 461.4 178.6 576 320 576C461.4 576 576 461.4 576 320C576 233 532.6 156.1 466.3 109.9C451.8 99.8 431.9 103.3 421.7 117.8C411.5 132.3 415.1 152.2 429.6 162.4C479.4 197.2 511.9 254.8 511.9 320C511.9 426 425.9 512 319.9 512C213.9 512 128 426 128 320C128 254.8 160.5 197.1 210.3 162.4z" />
          </svg>
          <span className="driving-view-footer__restart-label">Restart</span>
        </button>

        <div className="driving-view-footer__nav-slot">
          {showFooterNav && (
            <>
              <nav
                className={[
                  'driving-view-footer__nav driving-view-footer__nav--labels',
                  footerNavLocked ? 'driving-view-footer__nav--locked' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label="Main sections"
              >
                <button
                  type="button"
                  onClick={goToPrev}
                  disabled={footerNavLocked || currentIdx <= 0}
                  className="driving-view-footer__nav-arrow"
                  aria-label="Previous section"
                >
                  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                {NAV_ITEMS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goToCheckpoint(item.id)}
                    disabled={footerNavLocked}
                    className={[
                      'driving-view-footer__nav-label',
                      activeNav === item.id ? 'is-active' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={goToNext}
                  disabled={footerNavLocked || currentIdx < 0 || currentIdx === screenOrder.length - 1}
                  className="driving-view-footer__nav-arrow"
                  aria-label="Next section"
                >
                  <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </nav>

              <nav
                className={[
                  'driving-view-footer__nav driving-view-footer__nav--dots',
                  footerNavLocked ? 'driving-view-footer__nav--locked' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                aria-label="Main sections"
              >
                <div className="driving-view-footer__progress-track">
                  {NAV_ITEMS.map((item, idx) => (
                    <Fragment key={item.id}>
                      {idx > 0 && (
                        <span
                          className={[
                            'driving-view-footer__progress-segment',
                            currentIdx >= idx ? 'is-filled' : '',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          aria-hidden
                        />
                      )}
                      <button
                        type="button"
                        disabled={footerNavLocked}
                        className={[
                          'driving-view-footer__progress-dot',
                          activeNav === item.id ? 'is-active' : '',
                          currentIdx > idx ? 'is-complete' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => goToCheckpoint(item.id)}
                        aria-label={item.label}
                        aria-current={activeNav === item.id ? 'step' : undefined}
                      />
                    </Fragment>
                  ))}
                </div>
              </nav>
            </>
          )}
        </div>

        {isStarted && currentSlide !== null && !currentScreen && (
          <button
            type="button"
            onClick={handleSkip}
            className="driving-view-footer__skip"
          >
            <span>Skip</span>
            <svg fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M5 5l7 7-7 7" />
            </svg>
          </button>
        )}
      </div>
      )}

      {/* ── Main content area — dashboard panels and screens only ── */}
      <div
        className="absolute top-0 left-0 right-0"
        style={{ zIndex: 10, bottom: 'var(--driving-footer-height, 6rem)' }}
      >
        <div className="absolute inset-0 driving-view-stage">
          <AnimatePresence>
            {!isStarted && (
              <motion.div
                key="landing-hero"
                className="landing-hero"
                aria-hidden={false}
                initial={{ opacity: 1, y: 0, scale: 1 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.97 }}
                transition={LICENSE_PLATE_EXIT_TRANSITION}
              >
                <LicensePlate reportYear={report.reportYear} />
              </motion.div>
            )}
          </AnimatePresence>

          {showDashboardPanel && (
            <DashboardPanel
              key={`dashboard-${dashboardEpoch}-${
                currentScreen === 'hood'
                  ? `hood-${hoodSession}`
                  : currentScreen === 'diagnostics'
                    ? 'diagnostics'
                    : 'main'
              }`}
              report={report}
              journeySections={journeySections}
              isLanding={!isStarted}
              currentSlide={currentSlide}
              onBack={handleSlideBack}
              onNext={handleSlideNext}
              onStart={handleStart}
              isJourney={currentScreen === 'journey'}
              isHood={currentScreen === 'hood'}
              hoodPhase={hoodPhase}
              hoodSession={hoodSession}
              onHoodPhaseChange={setHoodPhase}
              onGoToHood={handleGoToHood}
              allowLeaveToHood={allowLeaveToHood}
              hideJourneyCounterCopy={hideJourneyCounterCopy}
              journeyFullReportHref={journeyFullReportHref}
              hideTopNav={hideJourneyDrivingScene}
              hoodEntryPhase={hoodEntryPhase}
              hoodNavTransition={hoodNavTransition}
              onDashboardExitComplete={handleDashboardExitComplete}
              onHoodPanelRiseComplete={handleHoodPanelRiseComplete}
              onHoodPanelFallComplete={handleHoodPanelFallComplete}
              onHoodNavTransitionMidpoint={handleHoodNavTransitionMidpoint}
              onHoodNavTransitionComplete={handleHoodNavTransitionComplete}
              onRequestStandardsToTireTransition={standardsToTireTransition}
              onRequestTireToStandardsTransition={tireToStandardsTransition}
              onFinishTireSequence={finishTireSequence}
              onBackToJourney={backToJourney}
              onJourneyMapExit={handleJourneyMapExit}
              onExitJourneyToIntro={handleExitJourneyToIntro}
              journeyInitialSectionIdx={journeyResumeSectionIdx}
              journeyInitialGpsPhase={journeyResumeGpsPhase}
              onPanelRef={assignDashboardPanelRef}
            />
          )}

          {isDiagnosticsFlow && diagnosticsStage === 'transition' && <DiagnosticsTransition />}
          {isDiagnosticsFlow && diagnosticsStage === 'final' && <FinalScenePlaceholder />}
          {currentScreen === 'diagnostics' && diagnosticsStage === 'full' && (
            <FullDiagnostics
              onBackToStart={
                sectionOnly && embedSection === 'diagnostics'
                  ? () => enterSectionOnlyCheckpoint('diagnostics')
                  : handleRestart
              }
              report={report}
            />
          )}
        </div>
      </div>
    </div>
  );
}
