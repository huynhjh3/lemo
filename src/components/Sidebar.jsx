import React, { useState } from "react";
import {
  LayoutDashboard, Building2, BarChart3, Workflow, Users as UsersIcon, LogOut, UploadCloud, Wrench, BookOpen, ShieldAlert, StickyNote, Inbox as InboxIcon,
  Search, User, Menu, X, ChevronDown, ChevronUp, Plus, Sun, Moon,
} from "lucide-react";
import { T, ROLE_LABELS, currentTheme, setTheme } from "../theme.js";
import { useAuth } from "../context/AuthContext.jsx";
import { searchEntities } from "../lib/search.js";

const RESULT_ICON = { company: Building2, contact: User, note: StickyNote };
// The 4 things worth a thumb reaching for right away on a phone — everything
// else (Revenue, Showroom, AI Assistant, and the owner-only back-office
// pages) is one tap further, behind "More", rather than filling the whole
// screen with a long nav list on first open.
const PRIMARY_IDS = ["overview", "companies", "pipeline", "inbox"];

function SearchBox({ query, setQuery, open, setOpen, results, selectResult }) {
  return (
    <div className="relative px-3 pt-3">
      <div className="flex items-center gap-2 rounded-lg px-2.5 py-2" style={{ background: T.surface2, border: `1px solid ${T.border}` }}>
        <Search size={13} style={{ color: T.textFaint }} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="Search companies, contacts, notes…"
          className="flex-1 min-w-0 text-xs outline-none bg-transparent"
          style={{ color: T.text, fontFamily: T.fontBody }}
        />
      </div>
      {open && query.trim().length >= 2 && (
        <div
          className="absolute left-3 right-3 mt-1 rounded-lg overflow-hidden z-10"
          style={{ background: T.surface2, border: `1px solid ${T.border}`, boxShadow: `0 8px 24px ${T.shadow}` }}
        >
          {results.length === 0 ? (
            <div className="text-xs px-3 py-2.5" style={{ color: T.textFaint }}>No matches</div>
          ) : (
            results.map((r) => {
              const Icon = RESULT_ICON[r.type];
              return (
                <button
                  key={r.key}
                  onClick={() => selectResult(r)}
                  className="w-full flex items-start gap-2 px-3 py-2 text-left"
                  style={{ borderBottom: `1px solid ${T.borderSoft}` }}
                >
                  <Icon size={12} style={{ color: T.amber, marginTop: 2, flexShrink: 0 }} />
                  <div className="min-w-0">
                    <div className="text-xs truncate" style={{ color: T.text }}>{r.label}</div>
                    <div className="text-[10px] truncate" style={{ color: T.textFaint }}>{r.sub}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

// Reachable from any page, not just the Companies tab — starting a new
// Lead is something you want to do the moment it comes up, not after
// navigating away from wherever you already are.
const Kbd = ({ children, color }) => (
  <span className="hidden md:inline text-[10px] px-1 rounded" style={{ border: `1px solid ${color}`, opacity: 0.7, fontFamily: T.fontMono }}>{children}</span>
);

// Persistent quick actions, reachable from any page (keyboard: N / I).
function ShortcutButtons({ onNewCompany, onImport }) {
  return (
    <div className="px-3 pt-3 flex flex-col gap-2">
      <button
        onClick={onNewCompany}
        className="w-full flex items-center justify-center gap-1.5 text-sm font-medium rounded-lg py-2"
        style={{ background: T.amber, color: T.bg, fontFamily: T.fontBody }}
      >
        <Plus size={15} /> New Company <Kbd color={T.bg}>N</Kbd>
      </button>
      <button
        onClick={onImport}
        className="w-full flex items-center justify-center gap-1.5 text-sm font-medium rounded-lg py-2"
        style={{ background: "transparent", color: T.amber, border: `1px solid ${T.amber}`, fontFamily: T.fontBody }}
      >
        <UploadCloud size={14} /> Import <Kbd color={T.amber}>I</Kbd>
      </button>
    </div>
  );
}

function NavList({ items, page, onSelect }) {
  return (
    <nav className="px-3 py-4 flex flex-col gap-1">
      {items.map((it) => {
        const active = page === it.id;
        return (
          <button
            key={it.id}
            onClick={() => onSelect(it)}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors"
            style={{
              background: active ? T.surface2 : "transparent",
              color: active ? T.amber : T.textDim,
              fontFamily: T.fontBody, fontWeight: active ? 600 : 500,
              borderLeft: active ? `2px solid ${T.amber}` : "2px solid transparent",
            }}
          >
            <it.icon size={16} />
            {it.label}
            {it.badge > 0 && (
              <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded-full" style={{ background: T.amber, color: T.bg, fontFamily: T.fontMono, fontWeight: 600 }}>{it.badge}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

// Light / dark switch. The choice is remembered on this device.
function ThemeToggle() {
  const [mode, setMode] = useState(currentTheme());
  const flip = () => { const next = mode === "light" ? "dark" : "light"; setTheme(next); setMode(next); };
  return (
    <button onClick={flip} title={mode === "light" ? "Switch to dark mode" : "Switch to light mode"} aria-label={mode === "light" ? "Switch to dark mode" : "Switch to light mode"} style={{ color: T.textFaint }}>
      {mode === "light" ? <Moon size={15} /> : <Sun size={15} />}
    </button>
  );
}

function ProfileFooter({ profile, showsRegion, signOut }) {
  const initials = profile?.name
    ? profile.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()
    : "?";
  return (
    <div className="px-5 py-4 flex items-center gap-2" style={{ borderTop: `1px solid ${T.borderSoft}` }}>
      <div
        className="rounded-full flex items-center justify-center text-xs font-semibold shrink-0"
        style={{ width: 28, height: 28, background: T.surface2, color: T.teal, fontFamily: T.fontMono }}
      >
        {initials}
      </div>
      <div className="flex-1 min-w-0">
        <div className="text-xs font-medium truncate" style={{ color: T.text }}>{profile?.name || "…"}</div>
        <div className="text-[11px]" style={{ color: T.textFaint }}>
          {ROLE_LABELS[profile?.role] || profile?.role}
          {showsRegion && profile?.region ? ` · ${profile.region}` : ""} · Lemo
        </div>
      </div>
      <ThemeToggle />
      <button onClick={signOut} title="Sign out" style={{ color: T.textFaint }}>
        <LogOut size={15} />
      </button>
    </div>
  );
}

export default function Sidebar({ page, setPage, setSelectedCompanyId, companies = [], notes = [], onNewCompany, onImport, inboxCount = 0 }) {
  const { profile, signOut } = useAuth();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const results = searchEntities(query, companies, notes);

  const selectResult = (r) => {
    if (r.type === "note") {
      setPage("notes");
      setSelectedCompanyId(null);
    } else {
      setSelectedCompanyId(r.companyId);
      setPage("companies");
    }
    setQuery("");
    setOpen(false);
    setMobileOpen(false);
  };
  const isGeoPartner = profile?.role === "geo_partner";
  const isOwner = profile?.role === "owner";
  const isBdConsultant = profile?.role === "bd_consultant";
  const showsRegion = isGeoPartner || isBdConsultant;
  const items = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "companies", label: "Companies", icon: Building2 },
    { id: "revenue", label: "Revenue", icon: BarChart3 },
    { id: "pipeline", label: "Pipeline", icon: Workflow },
    ...(isOwner ? [{ id: "inbox", label: "Inbox", icon: InboxIcon, badge: inboxCount }] : []),
    // Showroom tab hidden for now — booking lives in the Companies header; ShowroomPage is still routed (id "showroom").
    // Decks tab hidden for now — DecksPage is still routed in App.jsx (id "decks") and its code is kept.
    // Notes tab hidden for now — NotesPage is still routed (search results and note alerts open it).
    // AI Assistant tab hidden for now — its page (id "ai") is still routed in App.jsx.
    // Operations SOP is the BD Consultant / Strategic Partner workflow guide.
    ...(isBdConsultant || isGeoPartner ? [{ id: "how-to", label: "Operations SOP", icon: BookOpen }] : []),
    // Upload CSV, Team, and Management Tool are owner-only back-office pages.
    ...(isOwner ? [
      { id: "upload", label: "Upload CSV", icon: UploadCloud },
      { id: "team", label: "Team", icon: UsersIcon },
      { id: "management-tool", label: "Management Tool", icon: Wrench },
    ] : []),
  ];
  const primaryItems = items.filter((it) => PRIMARY_IDS.includes(it.id));
  const moreItems = items.filter((it) => !PRIMARY_IDS.includes(it.id));

  const goTo = (it) => {
    if (it.external) {
      window.open(it.external, "_blank", "noopener,noreferrer");
      return;
    }
    setPage(it.id);
    setSelectedCompanyId(null);
    setMobileOpen(false);
  };

  return (
    <>
      {/* Desktop: unchanged persistent sidebar. */}
      <div
        className="hidden md:flex md:flex-col md:justify-between md:shrink-0"
        style={{ width: 220, background: T.surface, borderRight: `1px solid ${T.border}`, height: "100%" }}
      >
        <div>
          <div className="flex items-center px-5 py-5" style={{ borderBottom: `1px solid ${T.borderSoft}` }}>
            <img src="/lemo-logo.png" alt="Lemo" style={{ height: 28, width: "auto" }} />
          </div>
          <ShortcutButtons onNewCompany={onNewCompany} onImport={onImport} />
          <SearchBox query={query} setQuery={setQuery} open={open} setOpen={setOpen} results={results} selectResult={selectResult} />
          <NavList items={items} page={page} onSelect={goTo} />
        </div>
        {isBdConsultant && (
          <div className="px-4 py-2.5 flex items-start gap-1.5" style={{ borderTop: `1px solid ${T.borderSoft}` }}>
            <ShieldAlert size={12} style={{ color: T.red, marginTop: 1, flexShrink: 0 }} />
            <span className="text-[10px]" style={{ color: T.red, fontFamily: T.fontMono, lineHeight: 1.3 }}>
              Do not share login credentials or LEMO company property
            </span>
          </div>
        )}
        <ProfileFooter profile={profile} showsRegion={showsRegion} signOut={signOut} />
      </div>

      {/* Mobile: a slim top bar, hamburger opens a full-screen drawer. */}
      <div
        className="flex md:hidden items-center justify-between px-4 shrink-0"
        style={{ height: 52, background: T.surface, borderBottom: `1px solid ${T.border}` }}
      >
        <img src="/lemo-logo.png" alt="Lemo" style={{ height: 22, width: "auto" }} />
        <button onClick={() => setMobileOpen(true)} style={{ color: T.text }} aria-label="Open menu">
          <Menu size={22} />
        </button>
      </div>

      {mobileOpen && (
        <div className="flex md:hidden fixed inset-0 z-50 flex-col" style={{ background: T.surface }}>
          <div className="flex items-center justify-between px-4" style={{ height: 52, borderBottom: `1px solid ${T.border}` }}>
            <img src="/lemo-logo.png" alt="Lemo" style={{ height: 22, width: "auto" }} />
            <button onClick={() => setMobileOpen(false)} style={{ color: T.text }} aria-label="Close menu">
              <X size={22} />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            <ShortcutButtons onNewCompany={() => { setMobileOpen(false); onNewCompany(); }} onImport={() => { setMobileOpen(false); onImport(); }} />
            <SearchBox query={query} setQuery={setQuery} open={open} setOpen={setOpen} results={results} selectResult={selectResult} />
            <NavList items={primaryItems} page={page} onSelect={goTo} />
            <div className="px-3">
              <button
                onClick={() => setShowMore((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs"
                style={{ color: T.textFaint, borderTop: `1px solid ${T.borderSoft}` }}
              >
                More
                {showMore ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>
            </div>
            {showMore && <NavList items={moreItems} page={page} onSelect={goTo} />}
          </div>
          {isBdConsultant && (
            <div className="px-4 py-2.5 flex items-start gap-1.5" style={{ borderTop: `1px solid ${T.borderSoft}` }}>
              <ShieldAlert size={12} style={{ color: T.red, marginTop: 1, flexShrink: 0 }} />
              <span className="text-[10px]" style={{ color: T.red, fontFamily: T.fontMono, lineHeight: 1.3 }}>
                Do not share login credentials or LEMO company property
              </span>
            </div>
          )}
          <ProfileFooter profile={profile} showsRegion={showsRegion} signOut={signOut} />
        </div>
      )}
    </>
  );
}
