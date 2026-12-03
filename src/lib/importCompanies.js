// Mass company import: read a CSV or XLSX, check its headers, and sort every row into
// "ready to import" or "skipped, and why", before anything is written.
//
// Columns (names are matched loosely, so "Company", "E-mail" or "Segment" work too):
//   Company name (required) · Contact name · Email · Phone · Region · Industry (all optional)
// A "Title" column (also "Title (as published)") becomes that contact's role; "GM email" counts as Email.
// A "Contact name" (or First name + Last name) ties the email and phone on that row to that person.
// A company can have several rows, one per person; they all land on the same company.
// A row only needs a company name. An email and/or phone number(s) become contacts; with neither,
// no contact is saved. Several phone columns ("Phone", "Phone 2", "Mobile"...) each add a number.
// A blank or unrecognised industry is left blank to pick later.
import Papa from "papaparse";
import JSZip from "jszip";
import { INDUSTRY_OPTIONS } from "../theme.js";

export const MAX_ROWS = 500;
export const REQUIRED = [
  { key: "name", label: "Company name", required: true, aliases: ["company name", "company", "name", "business name", "business", "account", "account name", "organization", "organisation"] },
  { key: "email", label: "Email", aliases: ["email", "e mail", "email address", "contact email", "contact e mail", "primary email", "gm email", "gm e mail", "general manager email"] },
  { key: "contact", label: "Contact name", aliases: ["contact name", "contact", "contact person", "person", "full name", "contact full name", "decision maker", "point of contact", "poc"] },
  { key: "first", label: "First name", hidden: true, aliases: ["first name", "first", "contact first name", "given name"] },
  { key: "last", label: "Last name", hidden: true, aliases: ["last name", "last", "surname", "family name", "contact last name"] },
  { key: "role", label: "Title", aliases: ["title", "title as published", "job title", "position", "role", "contact title"] },
  { key: "phone", label: "Phone", aliases: ["phone", "phone number", "telephone", "telephone number", "tel", "mobile", "mobile number", "cell", "cell phone", "cell number", "number", "contact phone", "contact number", "direct", "direct line", "office phone", "work phone", "main phone"] },
  { key: "region", label: "Region", aliases: ["region", "area", "territory", "market"] },
  { key: "industry", label: "Industry", aliases: ["industry", "segment", "category", "vertical"] },
];
export const OPTIONAL_LABELS = REQUIRED.filter((r) => !r.required && !r.hidden).map((r) => r.label);

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Same idea as the New Company form's duplicate check: "The Station Casinos Inc" equals "Station Casinos".
const STOP_WORDS = new Set(["the", "inc", "llc", "ltd", "co", "corp", "company", "group", "and", "of"]);
export const nameKey = (s) => String(s ?? "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9 ]/g, " ")
  .split(/\s+/).filter((w) => w && !STOP_WORDS.has(w)).join("");

// ---- Reading the file -------------------------------------------------------

const decodeXml = (s) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const textOf = (xml) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1])).join("");
const colIndex = (ref) => {
  let n = 0;
  for (const ch of ref.replace(/[^A-Z]/gi, "").toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

// First worksheet of an .xlsx as an array of rows (arrays of strings). Reads the zip directly,
// so no spreadsheet library is needed.
export async function readXlsx(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const read = async (path) => { const f = zip.file(path); return f ? f.async("string") : null; };
  const wb = await read("xl/workbook.xml");
  if (!wb) throw new Error("That doesn't look like an .xlsx file.");
  const rels = (await read("xl/_rels/workbook.xml.rels")) || "";
  const first = wb.match(/<sheet\b[^>]*>/);
  const rid = first && first[0].match(/r:id="([^"]+)"/)?.[1];
  let target = null;
  if (rid) {
    for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
      if (m[0].includes(`Id="${rid}"`)) target = m[0].match(/Target="([^"]+)"/)?.[1];
    }
  }
  const sheetPath = target ? (target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\//, "")}`) : "xl/worksheets/sheet1.xml";
  const sheet = await read(sheetPath);
  if (!sheet) throw new Error("Couldn't find the first sheet in that file.");

  const sstXml = await read("xl/sharedStrings.xml");
  const shared = sstXml ? [...sstXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1])) : [];

  const rows = [];
  for (const r of sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells = [];
    for (const c of (r[1] || "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const ref = attrs.match(/\br="([A-Z]+\d+)"/i)?.[1];
      const type = attrs.match(/\bt="([^"]+)"/)?.[1];
      const body = c[2] || "";
      let value = "";
      if (type === "s") value = shared[Number(body.match(/<v>([\s\S]*?)<\/v>/)?.[1])] ?? "";
      else if (type === "inlineStr") value = textOf(body);
      else value = decodeXml(body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "");
      const idx = ref ? colIndex(ref) : cells.length;
      while (cells.length < idx) cells.push("");
      cells[idx] = String(value).trim();
    }
    rows.push(cells);
  }
  return rows;
}

export function readCsv(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      skipEmptyLines: "greedy",
      complete: (res) => resolve(res.data.map((r) => r.map((v) => String(v ?? "").trim()))),
      error: (e) => reject(new Error(e.message || "Couldn't read that CSV.")),
    });
  });
}

// File -> { headers, rows } where rows are arrays of strings under the first non-empty row.
export async function readTable(file) {
  const name = (file.name || "").toLowerCase();
  let grid;
  if (name.endsWith(".csv") || name.endsWith(".txt") || file.type === "text/csv") grid = await readCsv(file);
  else if (name.endsWith(".xlsx")) grid = await readXlsx(await file.arrayBuffer());
  else if (name.endsWith(".xls")) throw new Error("Old .xls files aren't supported. Save it as .xlsx or .csv and try again.");
  else throw new Error("Choose a .csv or .xlsx file.");
  grid = grid.filter((r) => r.some((v) => v !== ""));
  if (grid.length === 0) throw new Error("That file is empty.");
  return { headers: grid[0], rows: grid.slice(1) };
}

// ---- Checking it --------------------------------------------------------------

// Every column that looks like a phone number ("Phone", "Phone 2", "Mobile"...), in file order.
const phoneAliases = REQUIRED.find((r) => r.key === "phone").aliases;
const isPhoneHeader = (h) => phoneAliases.includes(norm(h).replace(/ ?\d+$/, ""));
// Digits-only length 7-15 is a plausible number; anything else (a note, "N/A") is ignored.
const cleanPhone = (v) => {
  const t = String(v ?? "").trim().replace(/\.0+$/, "");
  const digits = t.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? t : "";
};

// Which column is which. `missing` lists required headers (only Company name) that aren't there.
export function mapHeaders(headers) {
  const cols = {};
  headers.forEach((h, i) => {
    const n = norm(h);
    for (const r of REQUIRED) if (!(r.key in cols) && r.aliases.includes(n)) cols[r.key] = i;
  });
  cols.phones = headers.map((h, i) => (isPhoneHeader(h) ? i : -1)).filter((i) => i >= 0);
  return { cols, missing: REQUIRED.filter((r) => r.required && !(r.key in cols)).map((r) => r.label) };
}

const matchIndustry = (raw) => {
  const n = norm(raw);
  if (!n) return { value: null };
  // Exact match first, then any part of a combined label ("Gaming / Entertainment" -> Entertainment).
  const hit = INDUSTRY_OPTIONS.find((o) => norm(o) === n)
    || String(raw).split(/[\/,|;]+/).map(norm).filter(Boolean)
      .map((part) => INDUSTRY_OPTIONS.find((o) => norm(o) === part)).find(Boolean);
  return hit ? { value: hit } : { value: null, unknown: String(raw).trim() };
};

// Sorts rows into ready / updates / skipped. `ctx` = { role, region, companies } from the signed-in user.
//   Owner: any region. Strategic Partner: their own region only (blank = theirs).
//   Consultant: the region column is ignored (an Owner assigns regions).
//   ready   = companies not in the CRM yet (with the `people` found on their rows)
//   updates = companies already in the CRM that get new contacts (`contacts`) and/or a phone/email
//             filled in on a contact that has the same name (`fills`)
export function analyze(headers, rows, ctx) {
  const { cols, missing } = mapHeaders(headers);
  if (missing.length) return { missing, ready: [], updates: [], skipped: [], notes: { noContact: 0, unknownIndustry: new Map(), regionIgnored: false } };

  const existingByKey = new Map(ctx.companies.map((c) => [nameKey(c.name), c]));
  const last10 = (v) => String(v ?? "").replace(/\D/g, "").slice(-10);
  const existingEmails = new Map();
  for (const c of ctx.companies) for (const p of c.contacts || []) {
    const e = (p.email || "").trim().toLowerCase();
    if (e) existingEmails.set(e, c.name);
  }
  const myRegion = (ctx.region || "").trim().toLowerCase();

  const ready = [];
  const updates = [];
  const skipped = [];
  const readyByKey = new Map();
  const updateByKey = new Map();
  const seenEmails = new Set();
  const notes = { noContact: 0, unknownIndustry: new Map(), regionIgnored: false };

  rows.forEach((row, i) => {
    const line = i + 2; // spreadsheet line number, header is line 1
    const get = (k) => (k in cols && k !== "phones" ? String(row[cols[k]] ?? "").trim() : "");
    const name = get("name");
    const email = get("email").toLowerCase();
    const phones = [...new Set(cols.phones.map((c) => cleanPhone(row[c])).filter(Boolean))];
    const contactName = get("contact") || [get("first"), get("last")].filter(Boolean).join(" ");
    const role = get("role");
    const person = { contactName, email, phones, role };
    const hasPerson = !!(contactName || email || phones.length);
    let region = get("region");
    const skip = (reason) => skipped.push({ line, name: name || "(no name)", reason });

    if (!name) return skip("No company name");
    const key = nameKey(name);
    if (!key) return skip("Company name has no letters or digits");
    if (email && !EMAIL_OK.test(email)) return skip(`Email doesn't look right (${get("email")})`);

    // ---- Already in the CRM: fill in / add contacts instead of skipping ----
    const co = existingByKey.get(key);
    if (co) {
      let up = updateByKey.get(key);
      const fresh = !up;
      if (fresh) up = { line, name: co.name, companyId: co.id, contacts: [], fills: [], have: new Set((co.contacts || []).map((p) => last10(p.phone)).filter(Boolean)), known: (co.contacts || []).map((p) => ({ id: p.id, role: p.role, name: p.name, key: norm(p.name), email: p.email, phone: p.phone, primary: p.primary })), queuedNames: new Set() };
      const emailNew = email && !existingEmails.has(email) && !seenEmails.has(email);
      const phonesNew = phones.filter((ph) => !up.have.has(last10(ph)));
      // Which existing contact does this row belong to? Same name, else same email, else (a row with
      // just a company-level number) the primary contact that has no phone yet.
      let match = contactName ? up.known.find((k) => k.key === norm(contactName)) : null;
      // The CRM may already hold this number on a contact with no real name (named by the number or
      // the email); find that contact by its number and give it the name from this row.
      if (!match && phones.length) match = up.known.find((k) => k.phone && phones.some((ph) => last10(ph) === last10(k.phone))) || null;
      if (!match && email) match = up.known.find((k) => (k.email || "").trim().toLowerCase() === email) || null;
      if (!match && !contactName && !email) match = up.known.find((k) => k.primary && !k.phone) || up.known.find((k) => !k.phone) || null;
      let did = false;
      if (match) {
        const fields = {};
        let extra = phonesNew;
        const placeholder = (k) => { const n = String(k.name || "").trim(); return !n || (n.replace(/\D/g, "").length >= 7 && !/[a-z]/i.test(n)) || (!!k.email && n.toLowerCase() === String(k.email).split("@")[0].toLowerCase()); };
        if (role && !match.role) { fields.role = role; match.role = role; }
        if (contactName && norm(match.name) !== norm(contactName) && placeholder(match)) { fields.name = contactName; match.name = contactName; match.key = norm(contactName); }
        if (emailNew && !match.email) { fields.email = email; seenEmails.add(email); }
        if (phonesNew.length && !match.phone) { fields.phone = phonesNew[0]; extra = phonesNew.slice(1); match.phone = phonesNew[0]; up.have.add(last10(phonesNew[0])); }
        if (Object.keys(fields).length) { up.fills.push({ id: match.id, name: match.name, fields }); did = true; }
        extra.forEach((ph, n) => { up.contacts.push({ name: `${match.name} (${n + 2})`, phone: ph, is_primary: false }); up.have.add(last10(ph)); did = true; });
      } else if ((contactName && !up.queuedNames.has(norm(contactName))) || emailNew || phonesNew.length) {
        const rowsOut = contactRows([{ contactName, email: emailNew ? email : "", phones: phonesNew, role }]);
        const noContactsYet = up.known.length === 0 && up.contacts.length === 0;
        rowsOut.forEach((c, n) => up.contacts.push({ ...c, is_primary: noContactsYet && n === 0 }));
        if (rowsOut.length) { did = true; if (emailNew) seenEmails.add(email); phonesNew.forEach((ph) => up.have.add(last10(ph))); if (contactName) up.queuedNames.add(norm(contactName)); }
      }
      if (!did) return skip(`Already in the CRM as ${co.name}, nothing new to add`);
      if (fresh) { updateByKey.set(key, up); updates.push(up); }
      return;
    }

    // ---- A company we don't have yet ----
    const prior = readyByKey.get(key);
    if (email && existingEmails.has(email)) return skip(`Email already saved on ${existingEmails.get(email)}`);
    if (email && seenEmails.has(email)) return skip("Email appears earlier in this file");
    if (prior) {
      // Another person at a company that appeared on an earlier row.
      if (!hasPerson) return skip("Appears earlier in this file");
      const haveNums = new Set(prior.phones.map(last10));
      const newPh = phones.filter((ph) => !haveNums.has(last10(ph)));
      const known = prior.people.some((q) => contactName && norm(q.contactName) === norm(contactName) && !email && !newPh.length);
      if (known || (!contactName && !email && !newPh.length)) return skip("Appears earlier in this file");
      prior.people.push({ contactName, email, phones: newPh, role });
      prior.phones.push(...newPh);
      if (email) seenEmails.add(email);
      return;
    }

    if (ctx.role === "geo_partner") {
      if (region && region.toLowerCase() !== myRegion) return skip(`Region ${region} is outside yours`);
      region = ctx.region || "";
    } else if (ctx.role === "bd_consultant") {
      if (region) notes.regionIgnored = true;
      region = "";
    }
    const ind = matchIndustry(get("industry"));
    if (ind.unknown) notes.unknownIndustry.set(ind.unknown, (notes.unknownIndustry.get(ind.unknown) || 0) + 1);
    if (!hasPerson) notes.noContact++;

    if (email) seenEmails.add(email);
    const entry = { line, name, email, phones: [...phones], people: hasPerson ? [person] : [], region: region || null, industry: ind.value };
    readyByKey.set(key, entry);
    ready.push(entry);
  });

  if (ready.length > MAX_ROWS) {
    const extra = ready.splice(MAX_ROWS);
    extra.forEach((r) => skipped.push({ line: r.line, name: r.name, reason: `Over the ${MAX_ROWS}-row limit; import the rest in another file` }));
  }
  return { missing: [], ready, updates, skipped, notes };
}

// A ready row -> the fields the New Company form creates, so imported companies match hand-made ones.
const FIXED_RENT_INDUSTRIES = ["Shopping Center", "Airport", "Transit"];
export function companyFields(r) {
  const fixed = FIXED_RENT_INDUSTRIES.includes(r.industry);
  return {
    name: r.name, industry: r.industry, region: r.region, stage: "Lead",
    deal_type: fixed ? "fixed_rent" : "enterprise", deal_value: fixed ? 100 : 0,
  };
}
// People -> contact rows to insert. A person's email and first number share one contact, named by
// "Contact name" (else the email's first part, else the number); each further number is another
// contact, "Name (2)". The very first contact is primary.
export function contactRows(people) {
  const out = [];
  for (const p of people || []) {
    const phones = p.phones || [];
    if (!p.contactName && !p.email && !phones.length) continue;
    const base = p.contactName || (p.email ? p.email.split("@")[0] : phones[0]);
    const first = { name: base, ...(p.role ? { role: p.role } : {}), ...(p.email ? { email: p.email } : {}), ...(phones[0] ? { phone: phones[0] } : {}) };
    out.push(first);
    phones.slice(1).forEach((ph, n) => out.push({ name: p.contactName ? `${p.contactName} (${n + 2})` : ph, phone: ph }));
  }
  return out.map((c, i) => ({ ...c, is_primary: i === 0 }));
}
