import {
  PhoneCall, Mail as MailIcon, Users, Wrench, StickyNote, Pencil,
} from "lucide-react";

// Colours are CSS variables (defined for dark and light in src/index.css), so switching theme is
// instant and every inline style, SVG fill and module-level constant follows it. Dark palette is the
// Lemo US Brand Playbook (Obsidian / Ember / Charcoal / Warm White / Ash / Iron); `teal` (healthy)
// and `red` (risk) are warm, brand-adjacent extensions.
export const T = {
  bg: "var(--c-bg)",
  surface: "var(--c-surface)",
  surface2: "var(--c-surface2)",
  border: "var(--c-border)",
  borderSoft: "var(--c-border-soft)",
  text: "var(--c-text)",
  textDim: "var(--c-text-dim)",
  textFaint: "var(--c-text-faint)",
  amber: "var(--c-amber)",    // Ember — brand accent, CTAs, data callouts
  teal: "var(--c-teal)",      // healthy/positive
  red: "var(--c-red)",        // risk/negative
  blue: "var(--c-blue)",      // region marker
  yellow: "var(--c-yellow)",  // region marker
  shadow: "var(--c-shadow)",
  overlay: "var(--c-overlay)",
  fontDisplay: "'Lora', serif",
  fontBody: "'Poppins', sans-serif",
  fontMono: "'IBM Plex Mono', monospace",
};

// A translucent version of a theme colour. `hex` is the old two-digit alpha suffix ("55", "14"...),
// kept so existing call sites read the same: `${alpha(T.amber, "55")}`.
export const alpha = (color, hex) => `color-mix(in srgb, ${color} ${Math.round((parseInt(hex, 16) / 255) * 100)}%, transparent)`;

// ---- Light / dark ------------------------------------------------------------------------------
// A saved choice wins; otherwise follow the device. Applied before the first paint (see main.jsx).
const KEY = "lemo-theme";
export function currentTheme() {
  try { const v = localStorage.getItem(KEY); if (v === "light" || v === "dark") return v; } catch { /* storage blocked */ }
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
export function applyTheme(mode) {
  document.documentElement.setAttribute("data-theme", mode);
}
export function setTheme(mode) {
  try { localStorage.setItem(KEY, mode); } catch { /* storage blocked */ }
  applyTheme(mode);
}
export const initTheme = () => applyTheme(currentTheme());

export const STATUS_META = {
  healthy: { color: T.teal, label: "Healthy" },
  attention: { color: T.amber, label: "Needs Attention" },
  risk: { color: T.red, label: "At Risk" },
};

export const STAGE_ORDER = ["Lead", "Contacted", "Proposal", "Negotiation", "Installed", "Stay in Contact"];
// One-line meaning of each stage, shown under the stage name on the Pipeline
// board so everyone files a company in the same place.
export const STAGE_DESCRIPTIONS = {
  Lead: "We sent an inquiry",
  Contacted: "We've got a response",
  Proposal: "We've got a conversation",
  Negotiation: "We've got interest",
  Installed: "Chair is installed",
  "Stay in Contact": "Not now — keep in touch",
};
export const STAGE_PROB = { Lead: 0.1, Contacted: 0.25, Proposal: 0.5, Negotiation: 0.75, Installed: 1, "Stay in Contact": 0 };

export const ACTIVITY_ICON = {
  call: PhoneCall, email: MailIcon, meeting: Users, install: Wrench, note: StickyNote, system: Pencil,
};

export const ROLE_LABELS = { owner: "Owner", bd_consultant: "BD Consultant", partner: "Partner", geo_partner: "Strategic Partner" };

// Kept intentionally short/punchy (not abbreviations of longer category
// names) — these labels are what Revenue by Industry groups and displays
// on, and a stakeholder screenshot reads better with "Hospitality" than
// "Hotel & Hospitality". Renaming an existing option does orphan whatever
// exact string older companies already have stored in industry (free
// text mirroring this list) until someone re-picks it from the dropdown.
export const INDUSTRY_OPTIONS = [
  "Casino", "Airport", "Hospitality", "Shopping Center", "Healthcare",
  "Manufacturing", "Office", "Coworking", "Fitness & Wellness", "Spa & Salon",
  "Retail", "Restaurant", "Residential", "Senior Living",
  "Education", "Corporate", "Transit", "Entertainment",
];
