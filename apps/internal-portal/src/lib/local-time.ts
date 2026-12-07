/**
 * Date-time formatting in the viewer's own time zone.
 *
 * Interview times are stored in UTC. Several staff screens used to slice the
 * ISO string, which showed a 09:30 IST interview as "04:00" (D-37). These
 * helpers format in the browser's zone instead. Call them from client
 * components whose data loads in the browser, so the server's UTC clock is
 * never what formats the value.
 */

const DATE_TIME: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
};
const TIME: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

function parse(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "Mon, 30 Nov 2026, 9:30 am", or null when there is no valid time. */
export function formatLocalDateTime(iso: string | null | undefined): string | null {
  const d = parse(iso);
  return d ? d.toLocaleString("en-IN", DATE_TIME) : null;
}

/** "Mon, 30 Nov 2026, 9:30 am–10:15 am" when both ends fall on the same local day. */
export function formatLocalWindow(
  start: string | null | undefined,
  end: string | null | undefined,
): string | null {
  const s = parse(start);
  if (!s) return null;
  const startStr = s.toLocaleString("en-IN", DATE_TIME);
  const e = parse(end);
  if (e && e.toDateString() === s.toDateString()) {
    return `${startStr}–${e.toLocaleTimeString("en-IN", TIME)}`;
  }
  return startStr;
}
