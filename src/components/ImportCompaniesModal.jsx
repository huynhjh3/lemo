import React, { useMemo, useRef, useState } from "react";
import { UploadCloud, Download } from "lucide-react";
import { T } from "../theme.js";
import Modal from "./Modal.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { insertCompaniesBulk, insertContactsBulk, updateContact } from "../lib/api/companies.js";
import { readTable, analyze, companyFields, contactRows, nameKey, MAX_ROWS, OPTIONAL_LABELS, TEMPLATE_CSV } from "../lib/importCompanies.js";

const CHUNK = 100;
const btn = "text-sm font-medium rounded-lg py-2.5";

function downloadTemplate() {
  const url = URL.createObjectURL(new Blob([TEMPLATE_CSV], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url; a.download = "company-import-template.csv";
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

// Bulk-add companies from a spreadsheet. Needs a Company name column; Email, Phone, Region and
// Industry are optional; each row becomes a Lead (and contacts from its email and phone numbers), exactly as
// if it had been added with New Company.
export default function ImportCompaniesModal({ companies, profiles = [], regionColors = {}, onClose, onDone }) {
  const { profile } = useAuth();
  // Owners and Strategic Partners can hand the whole import to one person; a Consultant's imports
  // are always their own (the database assigns them).
  const canAssign = profile?.role === "owner" || profile?.role === "geo_partner";
  const people = profiles.filter((p) => p.role !== "partner").sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  const [repId, setRepId] = useState("");
  // Owners can also give every row that has no region of its own a region (Strategic Partners are
  // fixed to theirs, and a Consultant's region is set by an Owner afterwards).
  const canPickRegion = profile?.role === "owner";
  const regions = [...new Set([...Object.keys(regionColors), ...companies.map((c) => c.region).filter(Boolean)])].sort((a, b) => a.localeCompare(b));
  const [regionPick, setRegionPick] = useState("");
  const inputRef = useRef(null);
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState(null); // { headers, rows }
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [result, setResult] = useState(null);
  const [showSkipped, setShowSkipped] = useState(false);

  const check = useMemo(
    () => (parsed ? analyze(parsed.headers, parsed.rows, { role: profile?.role, region: profile?.region, companies }) : null),
    [parsed, profile?.role, profile?.region, companies],
  );

  const choose = async (file) => {
    setError(null); setParsed(null); setResult(null); setShowSkipped(false);
    if (!file) return;
    setFileName(file.name);
    try { setParsed(await readTable(file)); } catch (e) { setError(e.message || "Couldn't read that file."); }
  };

  const run = async () => {
    setBusy(true); setError(null);
    const rows = check.ready;
    let companiesAdded = 0, contactsAdded = 0, contactProblem = null, existingUpdated = 0, filled = 0;
    try {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const chunk = rows.slice(i, i + CHUNK);
        setProgress(`Adding ${Math.min(i + CHUNK, rows.length)} of ${rows.length}…`);
        const created = await insertCompaniesBulk(chunk.map((r) => ({
          ...companyFields(r),
          ...(repId ? { rep_id: repId } : {}),
          ...(canPickRegion && regionPick && !r.region ? { region: regionPick } : {}),
        })));
        companiesAdded += created.length;
        const byKey = new Map(created.map((c) => [nameKey(c.name), c.id]));
        const contacts = chunk.filter((r) => byKey.has(nameKey(r.name))).flatMap((r) => contactRows(r.people).map((c) => ({ company_id: byKey.get(nameKey(r.name)), ...c })));
        if (contacts.length) {
          try { await insertContactsBulk(contacts); contactsAdded += contacts.length; } catch (e) { contactProblem = e.message || "contacts couldn't be saved"; }
        }
      }
      // Companies already in the CRM: add the new emails / phone numbers to them.
      const ups = check.updates || [];
      for (let i = 0; i < ups.length; i += CHUNK) {
        const chunk = ups.slice(i, i + CHUNK);
        setProgress(`Updating ${Math.min(i + CHUNK, ups.length)} of ${ups.length} existing…`);
        try {
          const toAdd = chunk.flatMap((u) => u.contacts.map((c) => ({ company_id: u.companyId, ...c })));
          if (toAdd.length) await insertContactsBulk(toAdd);
          contactsAdded += toAdd.length;
          const fills = chunk.flatMap((u) => u.fills);
          for (let f = 0; f < fills.length; f += 20) await Promise.all(fills.slice(f, f + 20).map((x) => updateContact(x.id, x.fields)));
          filled += fills.length;
          existingUpdated += chunk.length;
        } catch (e) { contactProblem = e.message || "contacts couldn't be saved"; }
      }
    } catch (e) {
      setError(`${companiesAdded ? `${companiesAdded} companies were added before it stopped. ` : ""}${e.message || "Something went wrong."}`);
    }
    setBusy(false); setProgress("");
    if (companiesAdded || existingUpdated) { setResult({ companiesAdded, existingUpdated, filled, contactsAdded, contactProblem, skipped: check.skipped }); onDone?.(); }
  };

  const notes = check?.notes;
  const unknown = notes?.unknownIndustry ? [...notes.unknownIndustry.entries()] : [];

  return (
    <Modal title="Import companies" onClose={onClose}>
      {result ? (
        <div className="flex flex-col gap-3 text-sm" style={{ color: T.text }}>
          <p>
            {result.companiesAdded > 0 && <>Added <b>{result.companiesAdded}</b> {result.companiesAdded === 1 ? "company" : "companies"} as Leads{repId ? `, assigned to ${people.find((p) => p.id === repId)?.name || "them"}` : ""}. </>}
            {result.existingUpdated > 0 && <>Added contacts to <b>{result.existingUpdated}</b> {result.existingUpdated === 1 ? "company" : "companies"} already in the CRM. </>}
            {result.contactsAdded} new {result.contactsAdded === 1 ? "contact" : "contacts"} saved{result.filled > 0 && <>, and {result.filled} existing {result.filled === 1 ? "contact" : "contacts"} got a name, phone or email filled in</>}.
          </p>
          {result.contactProblem && <p className="text-xs" style={{ color: T.red }}>Some contacts weren't saved: {result.contactProblem}</p>}
          {result.skipped.length > 0 && (
            <div className="text-xs">
              <div style={{ color: T.textDim }}>{result.skipped.length} {result.skipped.length === 1 ? "row was" : "rows were"} skipped:</div>
              <div className="mt-1.5 overflow-y-auto rounded-lg" style={{ maxHeight: 160, border: `1px solid ${T.border}` }}>
                {result.skipped.map((s) => (
                  <div key={s.line} className="px-3 py-1.5" style={{ borderBottom: `1px solid ${T.borderSoft}`, color: T.textDim }}>
                    <span style={{ color: T.textFaint }}>Line {s.line}</span> · {s.name} · {s.reason}
                  </div>
                ))}
              </div>
            </div>
          )}
          <button onClick={onClose} className={btn} style={{ background: T.amber, color: T.bg }}>Done</button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-xs" style={{ color: T.textDim, lineHeight: 1.5 }}>
            Upload a .csv or .xlsx with a <b>Company name</b> column. Optional: {OPTIONAL_LABELS.join(", ")} (other columns are ignored). Each row becomes a Lead; a <b>Contact name</b> ties the email and phone on that row to that person (one row per person is fine; a company can repeat). Without a name, an email or phone alone is saved as the contact, so replies file themselves. Up to {MAX_ROWS} rows at a time.
          </p>
          {canPickRegion && regions.length > 0 && (
            <label className="flex flex-col gap-1 text-xs" style={{ color: T.textDim }}>
              Region for rows that don't have one
              <select value={regionPick} onChange={(e) => setRegionPick(e.target.value)} disabled={busy} className="text-sm rounded-lg px-3 py-2 outline-none" style={{ background: T.surface2, border: `1px solid ${T.border}`, color: T.text, fontFamily: T.fontBody }}>
                <option value="">Leave blank</option>
                {regions.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </label>
          )}
          {canAssign && people.length > 0 && (
            <label className="flex flex-col gap-1 text-xs" style={{ color: T.textDim }}>
              Assign these companies to
              <select value={repId} onChange={(e) => setRepId(e.target.value)} disabled={busy} className="text-sm rounded-lg px-3 py-2 outline-none" style={{ background: T.surface2, border: `1px solid ${T.border}`, color: T.text, fontFamily: T.fontBody }}>
                <option value="">Nobody yet</option>
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === profile?.id ? " (you)" : ""}</option>)}
              </select>
              {repId && repId !== profile?.id && <span className="text-[11px]" style={{ color: T.textFaint }}>They'll get a "confirm assignment" alert on their Overview for each company.</span>}
            </label>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            <input ref={inputRef} type="file" accept=".csv,.xlsx,.txt" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
            <button onClick={() => inputRef.current?.click()} disabled={busy} className="flex items-center gap-1.5 text-sm rounded-lg px-3 py-2" style={{ background: T.surface2, border: `1px solid ${T.border}`, color: T.text }}>
              <UploadCloud size={14} /> {fileName ? "Choose another file" : "Choose file"}
            </button>
            <button onClick={downloadTemplate} className="flex items-center gap-1.5 text-xs" style={{ color: T.textFaint }}><Download size={12} /> Download template</button>
            {fileName && <span className="text-xs truncate" style={{ color: T.textFaint, maxWidth: 200 }}>{fileName}</span>}
          </div>

          {error && <p className="text-xs" style={{ color: T.red }}>{error}</p>}

          {check && check.missing.length > 0 && (
            <div className="rounded-lg p-3 text-xs flex flex-col gap-1" style={{ background: T.surface2, border: `1px solid ${T.red}66`, color: T.textDim }}>
              <span style={{ color: T.red }}>Missing column{check.missing.length > 1 ? "s" : ""}: {check.missing.join(", ")}</span>
              <span>Found: {parsed.headers.filter(Boolean).join(", ") || "no headers"}. Add it in the first row and upload again.</span>
            </div>
          )}

          {check && check.missing.length === 0 && (
            <>
              <div className="text-sm" style={{ color: T.text }}>
                <b>{check.ready.length}</b> ready to import{check.updates.length > 0 && <>, <b>{check.updates.length}</b> existing {check.updates.length === 1 ? "company gets" : "companies get"} new contacts</>}{check.skipped.length > 0 && <>, <b>{check.skipped.length}</b> skipped</>}
              </div>
              {check.ready.length > 0 && (
                <div className="rounded-lg overflow-hidden text-xs" style={{ border: `1px solid ${T.border}` }}>
                  {check.ready.slice(0, 6).map((r) => (
                    <div key={r.line} className="px-3 py-1.5 flex justify-between gap-2" style={{ borderBottom: `1px solid ${T.borderSoft}`, color: T.text }}>
                      <span className="truncate">{r.name}</span>
                      <span className="truncate" style={{ color: T.textFaint }}>{[r.industry, r.region, ...r.people.map((p) => [p.contactName, p.email, ...p.phones].filter(Boolean).join(" "))].filter(Boolean).join(" · ")}</span>
                    </div>
                  ))}
                  {check.ready.length > 6 && <div className="px-3 py-1.5" style={{ color: T.textFaint }}>and {check.ready.length - 6} more</div>}
                </div>
              )}
              {(notes.noContact > 0 || unknown.length > 0 || notes.regionIgnored) && (
                <ul className="text-[11px] flex flex-col gap-0.5" style={{ color: T.textFaint }}>
                  {notes.noContact > 0 && <li>{notes.noContact} without an email or phone will be added with no contact.</li>}
                  {unknown.length > 0 && <li>Industry left blank where it didn't match our list: {unknown.slice(0, 4).map(([n, c]) => `${n} (${c})`).join(", ")}{unknown.length > 4 ? ", …" : ""}.</li>}
                  {notes.regionIgnored && <li>The Region column is ignored for your role; an Owner assigns regions.</li>}
                </ul>
              )}
              {check.skipped.length > 0 && (
                <div className="text-xs">
                  <button onClick={() => setShowSkipped((s) => !s)} style={{ color: T.amber }}>{showSkipped ? "Hide" : "Show"} skipped rows</button>
                  {showSkipped && (
                    <div className="mt-1.5 overflow-y-auto rounded-lg" style={{ maxHeight: 160, border: `1px solid ${T.border}` }}>
                      {check.skipped.map((s) => (
                        <div key={s.line} className="px-3 py-1.5" style={{ borderBottom: `1px solid ${T.borderSoft}`, color: T.textDim }}>
                          <span style={{ color: T.textFaint }}>Line {s.line}</span> · {s.name} · {s.reason}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <button onClick={run} disabled={busy || (check.ready.length === 0 && check.updates.length === 0)} className={btn} style={{ background: T.amber, color: T.bg, opacity: busy || (check.ready.length === 0 && check.updates.length === 0) ? 0.6 : 1 }}>
                {busy ? progress || "Importing…" : check.ready.length === 0 ? `Add contacts to ${check.updates.length} existing ${check.updates.length === 1 ? "company" : "companies"}` : `Import ${check.ready.length} ${check.ready.length === 1 ? "company" : "companies"}${check.updates.length ? ` + update ${check.updates.length}` : ""}`}
              </button>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
