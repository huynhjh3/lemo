// Daily BD KPIs for the Pipeline tab.
//   New contacts: contacts added that day, plus companies added that day (a company added with no
//                 contact yet still counts once), credited to the company's rep. Target 15 a day.
//   Follow-ups:   companies that got outreach logged that day, having been contacted on an earlier
//                 day, and that were still before Negotiation (or in Stay in Contact) when it was
//                 logged. A company counts once per day. Target 10 a day.
// Everyone who works accounts has the same targets. They apply Monday to Friday; weekends have no target. Days follow Pacific time, like the
// rest of the app.
export const TARGETS = { newContacts: 15, followUps: 10 };
const TZ = "America/Los_Angeles";

const FOLLOW_STAGES = new Set(["Lead", "Contacted", "Proposal", "Stay in Contact"]);
// Things a rep does to reach out. A prospect's reply and a business-card photo are not outreach.
const OUTREACH_TYPES = new Set(["follow_up", "cold_call", "email", "text_message", "meeting", "other"]);
const isReply = (c) => /^Reply from /.test(c.notes || "");

export const dayKey = (iso) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
export const todayKey = () => dayKey(new Date().toISOString());
export const isWeekday = (key) => { const w = new Date(`${key}T12:00:00`).getDay(); return w >= 1 && w <= 5; };

// -> { days: Map<dayKey, Map<repId, { newContacts, followUps }>>, firstDay }
export function buildKpiDays(companies, repIds) {
  const days = new Map();
  let firstDay = null;
  const bump = (day, repId, field, n = 1) => {
    let reps = days.get(day);
    if (!reps) days.set(day, (reps = new Map()));
    let row = reps.get(repId);
    if (!row) reps.set(repId, (row = { newContacts: 0, followUps: 0 }));
    row[field] += n;
    if (!firstDay || day < firstDay) firstDay = day;
  };

  for (const c of companies) {
    if (!c.repId || !repIds.has(c.repId)) continue;
    // New contacts: every contact added that day, and a company added that day counts as at least
    // one even if no contact was saved with it (a bulk import of names only still counts). A company
    // added together with a contact is one, not two.
    const added = new Map();
    for (const p of c.contacts || []) if (p.createdAt) { const d = dayKey(p.createdAt); added.set(d, (added.get(d) || 0) + 1); }
    if (c.createdAt) { const d = dayKey(c.createdAt); if (!added.has(d)) added.set(d, 1); }
    for (const [d, n] of added) bump(d, c.repId, "newContacts", n);

    const log = [...(c.communicationsLog || [])].sort((a, b) => new Date(a.occurredAt) - new Date(b.occurredAt));
    if (!log.length) continue;
    const firstTouch = dayKey(log[0].occurredAt);
    const counted = new Set();
    for (const e of log) {
      const day = dayKey(e.occurredAt);
      if (day <= firstTouch || !OUTREACH_TYPES.has(e.type) || isReply(e)) continue;
      if (!FOLLOW_STAGES.has(e.stageAtLog || c.stage)) continue;
      if (counted.has(day)) continue;
      counted.add(day);
      bump(day, c.repId, "followUps");
    }
  }
  return { days, firstDay };
}

// One day's rows, one per BD, with whether each target was met.
export function dayRows(kpi, day, bds) {
  const reps = kpi.days.get(day);
  return bds.map((b) => {
    const r = reps?.get(b.id) || { newContacts: 0, followUps: 0 };
    return {
      ...b, ...r,
      contactsMet: r.newContacts >= TARGETS.newContacts,
      followUpsMet: r.followUps >= TARGETS.followUps,
      met: r.newContacts >= TARGETS.newContacts && r.followUps >= TARGETS.followUps,
    };
  });
}

// ---- Weekly view -------------------------------------------------------------------------------
// A week runs Monday to Sunday. Its target is five days of the daily targets, so activity on a weekend
// still counts toward the week even though a weekend day has no target of its own.
export const WEEK_TARGETS = { newContacts: TARGETS.newContacts * 5, followUps: TARGETS.followUps * 5 };
const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const weekStart = (key) => { const d = new Date(`${key}T12:00:00`); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return keyOf(d); };
// The seven day keys (Mon..Sun) of the week containing `key`.
export const weekDays = (key) => {
  const s = new Date(`${weekStart(key)}T12:00:00`);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(s); d.setDate(s.getDate() + i); return keyOf(d); });
};

// One row per BD with the week's totals and whether each weekly target was met.
export function weekRows(kpi, key, bds) {
  const days = weekDays(key);
  return bds.map((b) => {
    let newContacts = 0, followUps = 0;
    for (const d of days) { const r = kpi.days.get(d)?.get(b.id); if (r) { newContacts += r.newContacts; followUps += r.followUps; } }
    const contactsMet = newContacts >= WEEK_TARGETS.newContacts;
    const followUpsMet = followUps >= WEEK_TARGETS.followUps;
    return { ...b, newContacts, followUps, contactsMet, followUpsMet, met: contactsMet && followUpsMet };
  });
}

// The week's days with the chosen people's numbers added together (for the "By day" list).
export function weekByDay(kpi, key, bds) {
  return weekDays(key).map((day) => {
    let newContacts = 0, followUps = 0;
    for (const b of bds) { const r = kpi.days.get(day)?.get(b.id); if (r) { newContacts += r.newContacts; followUps += r.followUps; } }
    return { day, newContacts, followUps };
  });
}

// True once the week's last working day (Friday) has passed, so a missed target is final.
export const weekEnded = (key, today) => weekDays(key)[4] < today;

// Calendar colour for a day: "met" (everyone hit both), "missed" (no one did), "partial",
// "none" (weekend, future, or before there was any data).
export function dayStatus(kpi, day, bds, today) {
  if (!isWeekday(day) || day > today || !kpi.firstDay || day < kpi.firstDay || bds.length === 0) return "none";
  const rows = dayRows(kpi, day, bds);
  const met = rows.filter((r) => r.met).length;
  return met === rows.length ? "met" : met === 0 ? "missed" : "partial";
}
