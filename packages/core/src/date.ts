export function isoDay(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseIsoDay(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseIsoDay(s);
  d.setDate(d.getDate() + n);
  return isoDay(d);
}

export function formatDay(s: string): string {
  return parseIsoDay(s).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  if (isoDay(d) === isoDay(now)) {
    return d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export type TimeBucket = 'Today' | 'Yesterday' | 'Last 7 days' | 'Last 30 days' | 'Older';

export function timeBucket(ts: number, now = Date.now()): TimeBucket {
  const today = parseIsoDay(isoDay(new Date(now))).getTime();
  const day = 86400000;
  if (ts >= today) return 'Today';
  if (ts >= today - day) return 'Yesterday';
  if (ts >= today - 7 * day) return 'Last 7 days';
  if (ts >= today - 30 * day) return 'Last 30 days';
  return 'Older';
}

/** "just now", "5 min ago", "3 h ago", "yesterday", or a date. */
export function relativeTime(ts: number, now = Date.now()): string {
  const s = Math.round((now - ts) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.floor((parseIsoDay(isoDay(new Date(now))).getTime() - parseIsoDay(isoDay(new Date(ts))).getTime()) / 864e5);
  if (d === 1) return 'yesterday';
  if (d < 7) return `${d} days ago`;
  return new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** "Today at 1:04 AM", "Yesterday at 6:30 PM", "Nov 3 at 2:15 PM", "Nov 3, 2025 at 2:15 PM". */
export function friendlyTimestamp(ts: number, now = new Date()): string {
  const d = new Date(ts);
  const time = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const days = Math.round((parseIsoDay(isoDay(now)).getTime() - parseIsoDay(isoDay(d)).getTime()) / 864e5);
  if (days === 0) return `Today at ${time}`;
  if (days === 1) return `Yesterday at ${time}`;
  const date = d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
  return `${date} at ${time}`;
}

/** How a calendar day relates to today: "Today", "Yesterday", "Tomorrow", "3 days ago", "in 2 days". */
export function dayDistance(day: string, now = new Date()): string {
  const n = Math.round((parseIsoDay(day).getTime() - parseIsoDay(isoDay(now)).getTime()) / 864e5);
  if (n === 0) return 'Today';
  if (n === -1) return 'Yesterday';
  if (n === 1) return 'Tomorrow';
  return n < 0 ? `${-n} days ago` : `in ${n} days`;
}

/** Month label for a run of days: "November 2026", "Nov – Dec 2026", "Dec 2026 – Jan 2027". */
export function monthSpan(first: string, last: string): string {
  const a = parseIsoDay(first);
  const b = parseIsoDay(last);
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear())
    return a.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  if (a.getFullYear() === b.getFullYear())
    return `${a.toLocaleDateString(undefined, { month: 'short' })} – ${b.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`;
  return `${a.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })} – ${b.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`;
}
