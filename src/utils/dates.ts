import type { DayOfWeekIndex } from '../types';

/**
 * Formats a Date object as local YYYY-MM-DD without UTC drift.
 */
export function toLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parses a YYYY-MM-DD string into a local noon Date to avoid DST midnight edge issues.
 */
export function parseLocalIsoDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

/**
 * Converts JS getDay() (0=Sun..6=Sat) to ISO Monday-first DayOfWeekIndex (0=Mon..6=Sun).
 */
export function getDayOfWeekIndex(dateOrIso: Date | string = new Date()): DayOfWeekIndex {
  const d = typeof dateOrIso === 'string' ? parseLocalIsoDate(dateOrIso) : dateOrIso;
  const jsDay = d.getDay(); // 0=Sun, 1=Mon ... 6=Sat
  return ((jsDay + 6) % 7) as DayOfWeekIndex;
}

/**
 * Returns the YYYY-MM-DD of the Monday starting the week containing dateOrIso.
 */
export function getWeekStartMonday(dateOrIso: Date | string = new Date()): string {
  const d =
    typeof dateOrIso === 'string' ? parseLocalIsoDate(dateOrIso) : new Date(dateOrIso.getTime());
  d.setHours(12, 0, 0, 0);
  const idx = getDayOfWeekIndex(d);
  d.setDate(d.getDate() - idx);
  return toLocalIsoDate(d);
}

export function addDaysIso(isoDate: string, days: number): string {
  const d = parseLocalIsoDate(isoDate);
  d.setDate(d.getDate() + days);
  return toLocalIsoDate(d);
}

export function getWeekDatesFromMonday(weekStartMonday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysIso(weekStartMonday, i));
}

export const DAY_NAMES_EN = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

export const DAY_SHORT_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export const DAY_NAMES_TH = [
  'วันจันทร์',
  'วันอังคาร',
  'วันพุธ',
  'วันพฤหัสบดี',
  'วันศุกร์',
  'วันเสาร์',
  'วันอาทิตย์',
] as const;

export const DAY_SHORT_TH = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'] as const;

export function formatHumanDate(isoDate: string, lang: 'en' | 'th' = 'en'): string {
  const d = parseLocalIsoDate(isoDate);
  return d.toLocaleDateString(lang === 'th' ? 'th-TH-u-ca-gregory' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortMonthDay(isoDate: string, lang: 'en' | 'th' = 'en'): string {
  const d = parseLocalIsoDate(isoDate);
  return d.toLocaleDateString(lang === 'th' ? 'th-TH-u-ca-gregory' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export function formatDurationClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatPaceMinPerKm(secondsPerKm?: number): string {
  if (!secondsPerKm || !Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return '—';
  const mins = Math.floor(secondsPerKm / 60);
  const secs = Math.round(secondsPerKm % 60);
  if (secs === 60) {
    return `${mins + 1}:00 /km`;
  }
  return `${mins}:${String(secs).padStart(2, '0')} /km`;
}
