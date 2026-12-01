import React, { useState } from "react";
import { T, STAGE_ORDER, STAGE_DESCRIPTIONS } from "../theme.js";
import { StatusDot } from "../components/ui.jsx";
import { fmtMoney, fmtDealValue, dealValueUsd, daysBetween, TODAY, pipelineChairs } from "../lib/helpers.js";
import { useAuth } from "../context/AuthContext.jsx";
import { Armchair } from "lucide-react";
import ConversionCard, { ProjectionCard } from "../components/PipelineInsights.jsx";
import BdKpis from "../components/BdKpis.jsx";
import { DeclineReasonPicker, WhyWeLoseCard } from "../components/DeclineReason.jsx";
import { reasonLabel } from "../lib/declineReasons.js";

export default function PipelinePage({ companies, profiles = [], regionColors, goToCompany, updateCompany }) {
  const { profile } = useAuth();
  const isOwner = profile?.role === "owner";
  const isGeoPartner = profile?.role === "geo_partner";
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverStage, setDragOverStage] = useState(null);
  const [movingId, setMovingId] = useState(null);
  const [error, setError] = useState(null);
  const [reasonFor, setReasonFor] = useState(null); // company id just moved to Stay in Contact

  const onDrop = async (e, stage) => {
    e.preventDefault();
    setDragOverStage(null);
    const id = e.dataTransfer.getData("text/plain");
    setDraggingId(null);
    const company = companies.find((c) => c.id === id);
    if (!company || company.stage === stage) return;
    setMovingId(id);
    setError(null);
    try {
      await updateCompany(id, { stage });
      if (stage === "Stay in Contact") setReasonFor(id);
    } catch (err) {
      // e.g. the Installed-stage gate (migration 037) rejecting a company
      // whose Pre-Install Checklist isn't approved or bypassed yet — the
      // card stays put since the underlying company.stage never changed.
      setError(err.message || "Couldn't move that company — try again.");
    } finally {
      setMovingId(null);
    }
  };

  const chairs = pipelineChairs(companies);

  return (
    <div>
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <h1 style={{ fontFamily: T.fontDisplay, fontSize: 22, fontWeight: 600, color: T.text }}>Pipeline</h1>
        <div className="flex-1 flex justify-center" style={{ minWidth: 280 }}>
          <BdKpis companies={companies} profiles={profiles} />
        </div>
        <div
          className="flex flex-col items-end text-sm px-3 py-1.5 rounded-lg"
          style={{ background: T.surface, border: `1px solid ${T.border}`, color: T.text }}
          title={chairs.withoutChairs > 0 ? `${chairs.withoutChairs} open deal${chairs.withoutChairs === 1 ? " has" : "s have"} no chairs listed under Locations yet` : "Chairs listed under Locations"}
        >
          <div className="flex items-center gap-2">
            <Armchair size={15} style={{ color: T.amber }} />
            <span style={{ fontFamily: T.fontMono, fontWeight: 600 }}>{chairs.chairs}</span>
            <span style={{ color: T.textDim }}>chairs in pipeline</span>
          </div>
          <span className="text-[11px]" style={{ color: T.textFaint }}>
            {chairs.installedChairs} installed · {chairs.openChairs} in open deals
          </span>
        </div>
      </div>
      <p className="text-sm mb-3" style={{ color: T.textDim }}>Drag and drop a company card into another column to move it through the pipeline.</p>
      <div className="flex items-center gap-4 mb-5 flex-wrap">
        {Object.entries(regionColors).map(([region, color]) => (
          <span key={region} className="flex items-center gap-1.5 text-xs" style={{ color: T.textFaint }}>
            <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: color }} />
            {region}
          </span>
        ))}
        {isGeoPartner && (
          <span className="flex items-center gap-1.5 text-xs" style={{ color: T.textFaint }}>
            <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: T.amber }} />
            Your region
          </span>
        )}
      </div>
      {error && <p className="text-sm mb-4" style={{ color: T.red }}>{error}</p>}
      {reasonFor && companies.find((c) => c.id === reasonFor) && (
        <div className="mb-4">
          <DeclineReasonPicker
            company={companies.find((c) => c.id === reasonFor)}
            onClose={() => setReasonFor(null)}
            onSave={async (reason, note) => { await updateCompany(reasonFor, { decline_reason: reason, decline_note: note || null }); setReasonFor(null); }}
          />
        </div>
      )}
      {/* Narrower than ~6 columns' worth of space (phones, most tablets):
          horizontal swipe instead of squeezing every column down to
          nothing — the same 6 columns, just scrollable rather than a grid,
          until there's room for the real grid at md. snap-x makes a swipe
          settle on one column instead of stopping mid-column (which reads
          as clipped/broken rather than "more to scroll"); the fade on the
          right is the only visual cue mobile gets that there's more. */}
      <div className="relative">
        <div className="flex gap-3 items-start overflow-x-auto pb-2 snap-x snap-mandatory scroll-px-3 md:grid md:grid-cols-6 md:overflow-visible md:pb-0 md:snap-none">
          {STAGE_ORDER.map((stage) => {
          const deals = companies.filter((c) => c.stage === stage);
          const total = deals.reduce((s, c) => s + dealValueUsd(c), 0);
          const isDragOver = dragOverStage === stage;
          // Deal terms hide from non-owners once Installed — matches
          // CompanyProfile.jsx's dealFiguresHidden; every card in this
          // column shares the same stage, so the column's own total is
          // gated the same way as each card's figure.
          const dealFiguresHidden = !isOwner && stage === "Installed";
          return (
            <div
              key={stage}
              onDragOver={(e) => { e.preventDefault(); setDragOverStage(stage); }}
              onDragLeave={() => setDragOverStage((s) => (s === stage ? null : s))}
              onDrop={(e) => onDrop(e, stage)}
              className="rounded-xl p-3 transition-colors shrink-0 w-[240px] snap-start md:w-auto md:snap-align-none"
              style={{ background: T.surface, border: `1px solid ${isDragOver ? T.amber : T.border}`, minHeight: 200 }}
            >
              <div className="flex items-center justify-between mb-0.5">
                <span className="text-xs font-semibold" style={{ color: T.text, fontFamily: T.fontDisplay }}>{stage}</span>
                <span className="text-[11px]" style={{ color: T.textFaint, fontFamily: T.fontMono }}>{deals.length}</span>
              </div>
              <div className="text-[10px] mb-1.5" style={{ color: T.textDim }}>{STAGE_DESCRIPTIONS[stage]}</div>
              {!dealFiguresHidden && (
                <div className="text-[11px] mb-3" style={{ color: T.textFaint, fontFamily: T.fontMono }}>{fmtMoney(total)}</div>
              )}
              {/* Capped so a long column scrolls on its own instead of pushing the
                  conversion/projection cards far down the page. */}
              <div className="flex flex-col gap-2 overflow-y-auto pr-1" style={{ maxHeight: 460 }}>
                {deals.map((c) => {
                  const days = daysBetween(c.createdDate, TODAY);
                  // A Strategic Partner sees every region's companies here
                  // now (migration 039) — an amber edge marks which ones
                  // are actually theirs (their own region), overriding the
                  // region-color legend, vs. read-only visibility into
                  // everyone else's.
                  const isMine = isGeoPartner && c.region === profile.region;
                  const edgeColor = isMine ? T.amber : regionColors[c.region];
                  return (
                    <button
                      key={c.id}
                      draggable
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", c.id); setDraggingId(c.id); }}
                      onDragEnd={() => { setDraggingId(null); setDragOverStage(null); }}
                      onClick={() => goToCompany(c.id)}
                      className="text-left rounded-lg p-2.5 cursor-grab active:cursor-grabbing"
                      style={{
                        background: T.surface2, border: `1px solid ${edgeColor || T.borderSoft}`,
                        boxShadow: edgeColor ? `0 0 0 1px ${edgeColor}` : undefined,
                        opacity: draggingId === c.id || movingId === c.id ? 0.4 : 1,
                      }}
                    >
                      <div className="flex items-center gap-1.5 mb-1">
                        <StatusDot status={c.status} size={6} />
                        <span className="text-xs font-medium truncate" style={{ color: T.text }}>{c.name}</span>
                      </div>
                      {!dealFiguresHidden && (
                        <div className="text-[11px]" style={{ color: T.teal, fontFamily: T.fontMono }}>{fmtDealValue(c)}</div>
                      )}
                      <div className="text-[10px] mt-1" style={{ color: T.textFaint }}>{days}d in pipeline · {c.rep}</div>
                      {stage === "Stay in Contact" && (
                        <div className="text-[10px] mt-0.5" style={{ color: c.declineReason ? T.amber : T.textFaint }}>
                          {c.declineReason ? `Why: ${reasonLabel(c.declineReason)}` : "No reason yet"}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
        </div>
        <div
          className="pointer-events-none absolute right-0 top-0 bottom-2 w-8 md:hidden"
          style={{ background: `linear-gradient(to right, transparent, ${T.bg})` }}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 mt-6">
        <ConversionCard companies={companies} profile={profile} />
        <WhyWeLoseCard companies={companies} goToCompany={goToCompany} />
        {isOwner && <ProjectionCard companies={companies} />}
      </div>
    </div>
  );
}
