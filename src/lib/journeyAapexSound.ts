import { playAppAudio } from '@/lib/appAudio';
import aapexArrivalAlert from '@/assets/journey-aapex-arrival-alert.mp3';

const ALERT_VOLUME = 0.85;

/** AAPEX Next Stop slide — after webinar next transition completes. */
export function playAapex2026RerouteAlertSound(): void {
  if (typeof window === 'undefined') return;

  const audio = new Audio(aapexArrivalAlert);
  audio.volume = ALERT_VOLUME;
  playAppAudio(audio);
}
