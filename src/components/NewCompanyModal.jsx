import React, { useState } from "react";
import { T, INDUSTRY_OPTIONS, alpha } from "../theme.js";
import Modal from "./Modal.jsx";
import { useAuth } from "../context/AuthContext.jsx";

const FIXED_RENT_INDUSTRIES = ["Shopping Center", "Airport", "Transit"];
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const STOP_WORDS = new Set(["the", "inc", "llc", "ltd", "co", "corp", "company", "group", "and", "of"]);
const words = (s) => s.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !STOP_WORDS.has(w));

// Companies already in the CRM whose name is the same or very close
// ("Station Casinos" vs "The Station Casinos Inc"), so a lead isn't
// created twice — a warning only, never a block.
export function similarCompanies(name, companies) {
  const a = words(name);
  const aj = a.join("");
  if (aj.length < 4) return [];
  return companies
    .map((c) => {
      const b = words(c.name);
      const bj = b.join("");
      if (!bj) return { c, score: 0 };
      if (aj === bj) return { c, score: 1 };
      if (bj.length >= 4 && (aj.includes(bj) || bj.includes(aj))) return { c, score: 0.9 };
      const shared = a.filter((w) => b.includes(w)).length;
      return { c, score: shared / new Set([...a, ...b]).size };
    })
    .filter((m) => m.score >= 0.6)
    .sort((x, y) => y.score - x.score)
    .slice(0, 3)
    .map((m) => m.c);
}

// Trimmed to the bare minimum needed to get a Lead into the pipeline —
// everything else (city, code, rep, deal terms, notes) is filled in right
// after creation on the company's own Overview page, which opens straight
// into edit mode (see goToCompanyAndEditOverview in App.jsx) instead of
// asking for it all up front in a modal. A new company is always a Lead
// (rep/stage can both change later — no reason to ask either here) and
// always starts Enterprise/$0, except the same Fixed-Rent industry
// auto-suggest the old form had (Shopping Center/Airport/Transit are
// almost always a landlord relationship) — applied silently at creation
// since deal type itself isn't asked here anymore.
//
// Shared by CompaniesPage's own "+ New Company" button and the sidebar's
// persistent quick-add (App.jsx) — one modal, two entry points, so a
// company can be started from anywhere instead of only from the
// Companies tab.
export default function NewCompanyModal({ onClose, onCreate, companies = [], onOpenExisting }) {
  const { profile } = useAuth();
  const isOwner = profile?.role === "owner";
  const isGeoPartner = profile?.role === "geo_partner";
  const [form, setForm] = useState({ name: "", industry: "", region: isGeoPartner ? (profile.region || "") : "", contactName: "", contactEmail: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const inputStyle = { background: T.surface2, border: `1px solid ${T.border}`, color: T.text, fontFamily: T.fontBody };
  const similar = similarCompanies(form.name, companies);
  const email = form.contactEmail.trim().toLowerCase();
  // Replies are filed by matching the sender to a saved contact's email, so one address on two
  // companies would send replies to the wrong place. A warning only, never a block.
  const emailTaken = EMAIL_OK.test(email)
    ? companies.find((c) => c.contacts?.some((p) => (p.email || "").trim().toLowerCase() === email))
    : null;

  const submit = async (e) => {
    e.preventDefault();
    if (email && !EMAIL_OK.test(email)) { setError("That email address doesn't look right."); return; }
    setSaving(true);
    setError(null);
    try {
      const isFixedRentIndustry = FIXED_RENT_INDUSTRIES.includes(form.industry);
      await onCreate({
        name: form.name,
        industry: form.industry || null,
        region: form.region || null,
        stage: "Lead",
        deal_type: isFixedRentIndustry ? "fixed_rent" : "enterprise",
        deal_value: isFixedRentIndustry ? 100 : 0,
      }, email ? { name: form.contactName.trim() || email.split("@")[0], email, is_primary: true } : null);
    } catch (err) {
      setError(err.message || "Something went wrong — try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="New Company" onClose={onClose}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <input required placeholder="Company name" value={form.name} onChange={set("name")} className="w-full text-sm rounded-lg px-3 py-2 outline-none" style={inputStyle} />
        <select value={form.industry} onChange={set("industry")} className="text-sm rounded-lg px-3 py-2 outline-none" style={inputStyle}>
          <option value="">Select industry</option>
          {INDUSTRY_OPTIONS.map((i) => <option key={i} value={i}>{i}</option>)}
        </select>
        {similar.length > 0 && (
          <div className="rounded-lg p-2.5 text-xs flex flex-col gap-1.5" style={{ background: T.surface2, border: `1px solid ${alpha(T.amber, "55")}`, color: T.textDim }}>
            <span style={{ color: T.amber }}>Already in the CRM — is it one of these?</span>
            {similar.map((c) => (
              <button
                key={c.id} type="button"
                onClick={() => { onClose(); onOpenExisting?.(c.id); }}
                className="text-left flex items-center justify-between gap-2"
                style={{ color: T.text }}
              >
                <span>{c.name}</span>
                <span style={{ color: T.textFaint }}>{c.stage} · {c.rep}</span>
              </button>
            ))}
          </div>
        )}
        {(isOwner || isGeoPartner) && (
          <input
            placeholder="Region" value={form.region} onChange={set("region")} disabled={isGeoPartner}
            className="text-sm rounded-lg px-3 py-2 outline-none" style={{ ...inputStyle, opacity: isGeoPartner ? 0.6 : 1 }}
          />
        )}
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-2">
            <input placeholder="Contact name (optional)" value={form.contactName} onChange={set("contactName")} className="text-sm rounded-lg px-3 py-2 outline-none" style={inputStyle} />
            <input type="email" placeholder="Contact email" value={form.contactEmail} onChange={set("contactEmail")} className="text-sm rounded-lg px-3 py-2 outline-none" style={inputStyle} />
          </div>
          <p className="text-[11px]" style={{ color: T.textFaint }}>
            Add their email now and replies to your emails are filed on this company automatically.
          </p>
          {emailTaken && (
            <button type="button" onClick={() => { onClose(); onOpenExisting?.(emailTaken.id); }} className="text-left text-[11px]" style={{ color: T.amber }}>
              That email is already saved on {emailTaken.name}. Open it instead?
            </button>
          )}
        </div>
        {error && <p className="text-xs" style={{ color: T.red }}>{error}</p>}
        <button type="submit" disabled={saving} className="text-sm font-medium rounded-lg py-2.5 mt-1" style={{ background: T.amber, color: T.bg, fontFamily: T.fontBody, opacity: saving ? 0.7 : 1 }}>
          {saving ? "Creating…" : "Create company"}
        </button>
      </form>
    </Modal>
  );
}
