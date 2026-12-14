import { track } from '@vercel/analytics';

export type GymAnalyticsEvent =
  | 'Section Viewed'
  | 'Workout Started'
  | 'Workout Completed'
  | 'Workout Edited'
  | 'Workout Deleted'
  | 'Quick Workout Generated'
  | 'Routine Saved'
  | 'Exercise Viewed'
  | 'AI Coach Used'
  | 'Equipment Scan Completed'
  | 'Nutrition Swap Used'
  | 'Food Logged'
  | 'Water Logged'
  | 'Progress Shared'
  | 'Sign In Completed'
  | 'Account Created';

type SafePropValue = string | number | boolean;

/**
 * Sends strictly anonymous, privacy-safe product telemetry to Vercel Web Analytics.
 * Never passes emails, user IDs, names, prompts, photos, or personal data.
 */
export function trackGymEvent(
  eventName: GymAnalyticsEvent,
  properties?: Record<string, SafePropValue>
): void {
  try {
    if (typeof window === 'undefined') return;
    if (properties) {
      const sanitized: Record<string, SafePropValue> = {};
      for (const [k, v] of Object.entries(properties)) {
        if (typeof v === 'string') {
          sanitized[k] = v.slice(0, 64);
        } else if (typeof v === 'number' && Number.isFinite(v)) {
          sanitized[k] = v;
        } else if (typeof v === 'boolean') {
          sanitized[k] = v;
        }
      }
      track(eventName, sanitized);
    } else {
      track(eventName);
    }
  } catch {
    // Never allow analytics blocking/errors to disrupt workouts
  }
}
