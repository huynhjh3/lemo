import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Check, X } from "lucide-react";
import { T } from "../theme.js";
import { useAuth } from "../context/AuthContext.jsx";
import { TARGETS, WEEK_TARGETS, buildKpiDays, dayRows, dayStatus, isWeekday, todayKey, weekByDay, weekDays, weekEnded, weekRows, weekStart } from "../lib/bdKpis.js";

// "Some met" needs a colour clearly apart from the red of "missed", so it is a gold, not the brand orange.
const GOLD = "#D4A64A";
const STATUS_COLOR = { met: T.teal, missed: T.red, partial: GOLD, none: null };
const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
const label = (key, opts) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", opts);
const inputStyle = { background: T.surface2, border: `1px solid ${T.border}`, color: T.text, fontFamily: T.fontBody };

function Meter({ name, value, target }) {
  const pct = Math.min(1, target ? value / target : 0);
  const met = value >= target;
  return (
    <div className="flex flex-col gap-1" style={{ minWidth: 110 }}>
      <div className="flex items-baseline justify-between gap-2 text-[11px]">
        <span style={{ color: T.textDim }}>{name}</span>
        <span style={{ fontFamily: T.fontMono, color: met ? T.teal : T.text }}>{value}<span style={{ color: T.textFaint }}> / {target}</span></span>
      </div>
      <div className="rounded-full" style={{ height: 4, background: T.surface2 }}>
        <div className="rounded-full" style={{ height: 4, width: `${pct * 100}%`, background: met ? T.teal : T.amber }} />
      </div>
    </div>
  );
}

// Daily BD targets (15 new contacts, 10 follow-ups), shown in the Pipeline header with a drop-down
// calendar of which days they were met. Everyone has the targets; an Owner can look at Everyone or
// pick a person, and click any day. Everyone else sees only their own numbers.
export default function BdKpis({ companies, profiles = [] }) {
  const { profile } = useAuth();
  const isOwner = profile?.role === "owner";
  const today = todayKey();
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState("all");
  const [view, setView] = useState("day"); // "day" | "week"
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7)); // "YYYY-MM"
  const box = useRef(null);

  // Everyone who works accounts: internal people (not external Partners) who are the rep on a company.
  const people = useMemo(() => {
    if (!isOwner) return profile ? [{ id: profile.id, name: profile.name || "You" }] : [];
    const reps = new Set(companies.map((c) => c.repId).filter(Boolean));
    return profiles.filter((p) => p.role !== "partner" && reps.has(p.id)).map((p) => ({ id: p.id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [isOwner, profile, profiles, companies]);
  const chosen = personId === "all" ? people : people.filter((p) => p.id === personId);
  const kpi = useMemo(() => buildKpiDays(companies, new Set(chosen.map((p) => p.id))), [companies, personId, people]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (people.length === 0) return null;

  const weekly = view === "week";
  const rows = weekly ? weekRows(kpi, day, chosen) : dayRows(kpi, day, chosen);
  const total = rows.reduce((a, r) => ({ c: a.c + r.newContacts, f: a.f + r.followUps }), { c: 0, f: 0 });
  const n = chosen.length;
  const goal = weekly ? WEEK_TARGETS : TARGETS;
  const wDays = weekDays(day);
  const sameWeek = weekStart(day) === weekStart(today);
  const ended = weekly && weekEnded(day, today);
  const weekRange = `${label(wDays[0], { month: "short", day: "numeric" })} – ${label(wDays[6], { month: "short", day: "numeric" })}`;
  const dayLabel = weekly ? (sameWeek ? "This week" : `Week of ${label(wDays[0], { month: "short", day: "numeric" })}`)
    : day === today ? "Today" : label(day, { weekday: "short", month: "short", day: "numeric" });
  const who = personId === "all" ? (isOwner ? "Everyone" : "You") : chosen[0]?.name;

  // Calendar grid for `month`
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const daysIn = new Date(y, m, 0).getDate();
  const cells = [...Array(first.getDay()).fill(null), ...Array.from({ length: daysIn }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`)];
  const shiftMonth = (d) => { const t = new Date(y, m - 1 + d, 1); setMonth(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`); };
  const canNext = month < today.slice(0, 7);

  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-4 text-left px-3 py-1.5 rounded-lg"
        style={{ background: T.surface, border: `1px solid ${open ? T.amber : T.border}`, color: T.text }}
        title="BD targets. Click for the calendar and the daily / weekly view."
      >
        <div className="flex flex-col">
          <span className="text-[11px]" style={{ color: T.textFaint }}>BD KPIs · {who}</span>
          <span className="text-xs font-medium">{dayLabel}{!weekly && !isWeekday(day) ? " (weekend, no target)" : ""}</span>
        </div>
        <Meter name="New contacts" value={total.c} target={goal.newContacts * n} />
        <Meter name="Follow-ups" value={total.f} target={goal.followUps * n} />
        <ChevronDown size={14} style={{ color: T.textFaint, transform: open ? "rotate(180deg)" : "none" }} />
      </button>

      {open && (
        <div
          className="absolute z-30 mt-2 rounded-xl p-3 flex flex-col gap-3"
          style={{ background: T.surface, border: `1px solid ${T.border}`, width: "min(360px, 92vw)", left: "50%", transform: "translateX(-50%)", boxShadow: "0 12px 32px rgba(0,0,0,0.45)" }}
        >
          <div className="flex items-center gap-2">
            <select value={view} onChange={(e) => setView(e.target.value)} className="text-sm rounded-lg px-3 py-1.5 outline-none" style={inputStyle} aria-label="View">
              <option value="day">Daily view</option>
              <option value="week">Weekly view</option>
            </select>
            {isOwner && (
              <select value={personId} onChange={(e) => setPersonId(e.target.value)} className="flex-1 min-w-0 text-sm rounded-lg px-3 py-1.5 outline-none" style={inputStyle} aria-label="Person">
                <option value="all">Everyone</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            )}
          </div>

          <div className="flex items-center justify-between">
            <button onClick={() => shiftMonth(-1)} style={{ color: T.textDim }} aria-label="Previous month"><ChevronLeft size={16} /></button>
            <span className="text-sm font-semibold" style={{ color: T.text, fontFamily: T.fontDisplay }}>{label(`${month}-01`, { month: "long", year: "numeric" })}</span>
            <button onClick={() => shiftMonth(1)} disabled={!canNext} style={{ color: T.textDim, opacity: canNext ? 1 : 0.3 }} aria-label="Next month"><ChevronRight size={16} /></button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAYS.map((w, i) => <span key={i} className="text-[10px]" style={{ color: T.textFaint }}>{w}</span>)}
            {cells.map((key, i) => {
              if (!key) return <span key={`b${i}`} />;
              const future = key > today;
              const status = dayStatus(kpi, key, chosen, today);
              const color = STATUS_COLOR[status];
              const selected = weekly ? weekStart(key) === weekStart(day) : key === day;
              return (
                <button
                  key={key} disabled={future} onClick={() => setDay(key)}
                  className="text-xs rounded-md py-1.5"
                  style={{
                    background: color ? `${color}2e` : "transparent",
                    color: future ? T.textFaint : T.text,
                    border: `1px solid ${selected ? T.amber : color ? `${color}66` : "transparent"}`,
                    opacity: future ? 0.4 : !isWeekday(key) ? 0.6 : 1,
                    fontWeight: key === today ? 700 : 400,
                    fontFamily: T.fontMono,
                  }}
                  title={status === "none" ? (isWeekday(key) ? "No data" : "Weekend, no target") : status === "met" ? "Targets met" : status === "missed" ? "Targets missed" : "Some met, some missed"}
                >
                  {Number(key.slice(8))}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 text-[10px] flex-wrap" style={{ color: T.textFaint }}>
            {[["met", personId === "all" && n > 1 ? "Everyone met both" : "Met both"], ["partial", "Some met"], ["missed", personId === "all" && n > 1 ? "No one met both" : "Missed"]].map(([k, text]) => (
              <span key={k} className="flex items-center gap-1"><span style={{ width: 9, height: 9, borderRadius: 3, background: `${STATUS_COLOR[k]}66`, display: "inline-block" }} />{text}</span>
            )).filter((_, i) => i !== 1 || (personId === "all" && n > 1))}
            <span>{weekly ? "Colours show each day. Click a day to pick its week" : "Weekends have no target"}</span>
          </div>

          <div className="flex flex-col pt-2" style={{ borderTop: `1px solid ${T.borderSoft}` }}>
            <div className="text-xs mb-1.5" style={{ color: T.textDim }}>
              {weekly ? `Week of ${weekRange}${sameWeek ? " (this week)" : ""}` : label(day, { weekday: "long", month: "long", day: "numeric" })}
            </div>
            {rows.map((r) => (
              <div key={r.id} className="flex flex-col gap-0.5 text-xs py-1.5" style={{ borderBottom: `1px solid ${T.borderSoft}` }}>
                <span className="truncate" style={{ color: T.text }}>{r.name}</span>
                <span className="flex items-center gap-4 flex-wrap" style={{ fontFamily: T.fontMono }}>
                  {[[r.contactsMet, r.newContacts, goal.newContacts, "contacts"], [r.followUpsMet, r.followUps, goal.followUps, "follow-ups"]].map(([met, v, t, name]) => (
                    <span key={name} className="flex items-center gap-1" style={{ color: met ? T.teal : T.textDim }}>
                      {met ? <Check size={11} /> : weekly && !ended ? <span style={{ width: 11 }} /> : <X size={11} style={{ color: T.red }} />} {v}/{t} {name}
                    </span>
                  ))}
                </span>
              </div>
            ))}

            {weekly && (
              <div className="flex flex-col mt-2">
                <div className="text-[10px] mb-1" style={{ color: T.textFaint }}>By day (click a day to open it)</div>
                {weekByDay(kpi, day, chosen).map((d) => {
                  const future = d.day > today;
                  const work = isWeekday(d.day);
                  const cMet = work && d.newContacts >= TARGETS.newContacts * n;
                  const fMet = work && d.followUps >= TARGETS.followUps * n;
                  return (
                    <button
                      key={d.day} disabled={future}
                      onClick={() => { setDay(d.day); setView("day"); }}
                      className="flex items-center justify-between text-xs py-1 text-left"
                      style={{ borderBottom: `1px solid ${T.borderSoft}`, opacity: future ? 0.4 : work ? 1 : 0.7, color: T.text }}
                    >
                      <span>{label(d.day, { weekday: "short", month: "short", day: "numeric" })}{work ? "" : " (no target)"}</span>
                      <span className="flex items-center gap-4" style={{ fontFamily: T.fontMono }}>
                        <span style={{ color: cMet ? T.teal : T.textDim }}>{future ? "–" : d.newContacts} contacts</span>
                        <span style={{ color: fMet ? T.teal : T.textDim }}>{future ? "–" : d.followUps} follow-ups</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <p className="text-[10px] mt-2" style={{ color: T.textFaint, lineHeight: 1.5 }}>
              {weekly && `Weekly target = five days of the daily targets (${WEEK_TARGETS.newContacts} contacts, ${WEEK_TARGETS.followUps} follow-ups each). The week runs Monday to Sunday, so weekend work counts toward it. `}
              New contacts = prospects added that day (a contact, or a company added without one), credited to the assigned person. Follow-ups = companies you reached out to again that day (already contacted on an earlier day, and before Negotiation or in Stay in Contact); one per company per day. Replies and business-card photos don't count.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
