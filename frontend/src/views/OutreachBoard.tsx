import React, { useId, useRef, useState } from "react";
import { exportLeadsJson, parseImportedLeadsJson } from "../lib/boardStorage";
import {
  formatUsd,
  formatWageLevel,
  OUTREACH_STAGE_LABELS,
  OUTREACH_STAGES,
} from "../lib/discourse";
import type { OutreachStage, TrackedLead } from "../lib/types";
import {
  IconArrowRight,
  IconCopy,
  IconDownload,
  IconExternalLink,
  IconMail,
  IconNote,
  IconPhone,
  IconShield,
  IconTrash,
} from "../components/primitives/Icons";
import { useAnnouncer } from "../components/primitives/LiveAnnouncer";
import { SheetDrawer } from "../components/primitives/SheetDrawer";
import { TopLayerSelect } from "../components/primitives/TopLayerSelect";

interface OutreachBoardProps {
  leads: TrackedLead[];
  onMoveStage: (id: string, nextStage: OutreachStage) => void;
  onUpdateLead: (id: string, patch: Partial<Pick<TrackedLead, "notes" | "target_role">>) => void;
  onRemoveLead: (id: string) => void;
  onReplaceAllLeads: (items: TrackedLead[]) => void;
  onOpenWorkerRights: () => void;
}

const STAGE_SELECT_OPTIONS = OUTREACH_STAGES.map((s) => ({
  value: s,
  label: OUTREACH_STAGE_LABELS[s],
}));

export function OutreachBoard({
  leads,
  onMoveStage,
  onUpdateLead,
  onRemoveLead,
  onReplaceAllLeads,
  onOpenWorkerRights,
}: OutreachBoardProps) {
  const announce = useAnnouncer();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const roleInputId = useId();
  const notesInputId = useId();

  const [activeLeadId, setActiveLeadId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const activeLead = leads.find((l) => l.id === activeLeadId) ?? null;

  const handleExport = () => {
    const blob = new Blob([exportLeadsJson(leads)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `localhire_outreach_board_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    announce(`Exported ${leads.length} tracked employers to JSON.`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const imported = parseImportedLeadsJson(text);
      onReplaceAllLeads(imported);
      announce(`Imported ${imported.length} tracked employers into your browser board.`);
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : "Failed to import JSON file.");
    } finally {
      e.target.value = "";
    }
  };

  const nextStageOf = (stage: OutreachStage): OutreachStage | null => {
    const idx = OUTREACH_STAGES.indexOf(stage);
    return idx >= 0 && idx < OUTREACH_STAGES.length - 1 ? OUTREACH_STAGES[idx + 1]! : null;
  };

  return (
    <div className="flex flex-col gap-4 p-4">
      {/* Uniform h-8 action horizon (FE-UX-3) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stroke-subtle pb-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
          <span>Stored locally in your browser (zero account or server sync).</span>
          <span className="tabular-nums font-semibold text-ink-primary">{leads.length} tracked</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenWorkerRights}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-2"
          >
            <IconShield />
            <span>Worker Rights & Reporting</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={leads.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-2 disabled:opacity-40"
          >
            <IconDownload />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-2"
          >
            <span>Import JSON</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="visually-hidden"
            aria-label="Import Outreach Board JSON backup"
          />
        </div>
      </div>

      {importError && (
        <div role="alert" className="rounded-sm border border-stroke-default bg-tint-critical px-3 py-2 text-xs text-signal-critical">
          {importError}
        </div>
      )}

      {/* 4 Kanban Columns with capped internal scroll (FE-LAY-1) */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {OUTREACH_STAGES.map((stage) => {
          const colItems = leads.filter((l) => l.stage === stage);
          return (
            <section
              key={stage}
              aria-label={`${OUTREACH_STAGE_LABELS[stage]} stage column`}
              className="flex flex-col rounded-sm border border-stroke-default bg-surface-2 fc-surface"
            >
              <div className="flex h-9 items-center justify-between border-b border-stroke-subtle px-3 text-xs">
                <h2 className="font-semibold text-ink-primary">{OUTREACH_STAGE_LABELS[stage]}</h2>
                <span className="tabular-nums rounded-xs bg-surface-3 px-1.5 py-0.5 text-[11px] font-semibold text-ink-secondary">
                  {colItems.length}
                </span>
              </div>

              <div className="max-h-[calc(100dvh-14rem)] overflow-y-auto divide-y divide-stroke-subtle bg-surface-1">
                {colItems.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-ink-muted">No employers in {OUTREACH_STAGE_LABELS[stage]}.</p>
                ) : (
                  colItems.map((lead) => {
                    const next = nextStageOf(lead.stage);
                    return (
                      <article key={lead.id} className="group px-3 py-2.5 transition-colors hover:bg-surface-2">
                        {/* 2-Zone Card Row 1: Identity + quiet 24px micro-controls (FE-UX-4) */}
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setActiveLeadId(lead.id)}
                            className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-ink-primary hover:text-accent-navy"
                          >
                            {lead.display_name}
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            {next && (
                              <button
                                type="button"
                                aria-label={`Move ${lead.display_name} to ${OUTREACH_STAGE_LABELS[next]}`}
                                onClick={() => {
                                  onMoveStage(lead.id, next);
                                  announce(`Moved ${lead.display_name} to ${OUTREACH_STAGE_LABELS[next]}.`);
                                }}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-xs border border-transparent text-ink-muted transition-colors hover:border-stroke-default hover:bg-surface-1 hover:text-ink-primary"
                              >
                                <IconArrowRight />
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Open notes for ${lead.display_name}`}
                              onClick={() => setActiveLeadId(lead.id)}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-xs border border-transparent text-ink-muted transition-colors hover:border-stroke-default hover:bg-surface-1 hover:text-ink-primary"
                            >
                              <IconNote />
                            </button>
                          </div>
                        </div>

                        {/* 2-Zone Card Row 2: Single-line metadata */}
                        <div className="mt-1 flex items-center gap-1.5 truncate text-[11px] text-ink-muted">
                          <span className="min-w-0 truncate text-ink-secondary">{lead.target_role}</span>
                          <span>·</span>
                          <span className="tabular-nums shrink-0">{formatUsd(lead.attested_wage_usd)}</span>
                          <span>·</span>
                          <span className="tabular-nums shrink-0">{lead.direct_employer_score}/100</span>
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Slide-Over Notes & Stage Sheet Drawer (FE-UX-4) */}
      <SheetDrawer
        open={activeLead !== null}
        onClose={() => setActiveLeadId(null)}
        title={activeLead?.display_name ?? "Employer Notes"}
        subtitle={activeLead ? `${activeLead.location_label} · Score ${activeLead.direct_employer_score}/100` : undefined}
      >
        {activeLead && (
          <>
            <div className="space-y-3 p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TopLayerSelect
                  label="Outreach Stage"
                  hideLabel={false}
                  value={activeLead.stage}
                  options={STAGE_SELECT_OPTIONS}
                  onChange={(val) => {
                    const next = val as OutreachStage;
                    onMoveStage(activeLead.id, next);
                    announce(`Moved ${activeLead.display_name} to ${OUTREACH_STAGE_LABELS[next]}.`);
                  }}
                />
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {activeLead.poc_email && (
                    <a
                      href={`mailto:${encodeURIComponent(activeLead.poc_email)}?subject=${encodeURIComponent(`Local U.S. Applicant — ${activeLead.target_role} (${activeLead.location_label})`)}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-accent-navy px-3 text-xs font-semibold text-on-solid transition-colors hover:bg-accent-teal"
                    >
                      <IconMail />
                      <span>Email Directly</span>
                    </a>
                  )}
                  <a
                    href={activeLead.careers_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs font-medium text-ink-primary transition-colors hover:border-stroke-strong hover:bg-surface-2"
                  >
                    <span>Careers Page</span>
                    <IconExternalLink />
                  </a>
                </div>
              </div>

              {(activeLead.poc_email || activeLead.poc_phone) && (
                <div className="rounded-sm border border-stroke-subtle bg-surface-2 p-2.5 text-xs">
                  <div className="font-semibold text-ink-primary">
                    {activeLead.poc_name ?? "Official Filing Contact"}
                  </div>
                  {activeLead.poc_email && (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-accent-navy break-all">{activeLead.poc_email}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard
                            .writeText(activeLead.poc_email!)
                            .then(() => announce(`Copied ${activeLead.poc_email} to clipboard.`))
                            .catch(() => {});
                        }}
                        className="inline-flex h-6 items-center gap-1 rounded-xs border border-stroke-default bg-surface-1 px-1.5 text-[11px]"
                      >
                        <IconCopy className="h-3 w-3" />
                        <span>Copy</span>
                      </button>
                    </div>
                  )}
                  {activeLead.poc_phone && (
                    <div className="tabular-nums mt-1 inline-flex items-center gap-1.5 text-ink-secondary">
                      <IconPhone className="h-3 w-3 text-ink-muted" />
                      <span>{activeLead.poc_phone}</span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label htmlFor={roleInputId} className="block text-xs font-medium text-ink-secondary">
                  Target Role
                </label>
                <input
                  id={roleInputId}
                  type="text"
                  value={activeLead.target_role}
                  onChange={(e) => onUpdateLead(activeLead.id, { target_role: e.target.value })}
                  className="mt-1 h-8 w-full rounded-sm border border-stroke-default bg-surface-1 px-2.5 text-xs text-ink-primary"
                />
              </div>

              <div>
                <label htmlFor={notesInputId} className="block text-xs font-medium text-ink-secondary">
                  Application & Outreach Notes
                </label>
                <textarea
                  id={notesInputId}
                  rows={5}
                  value={activeLead.notes}
                  onChange={(e) => onUpdateLead(activeLead.id, { notes: e.target.value })}
                  placeholder="Record application link, hiring manager outreach, interview dates, or wage benchmark notes..."
                  className="mt-1 w-full rounded-sm border border-stroke-default bg-surface-1 p-2.5 text-xs text-ink-primary"
                />
              </div>

              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span className="tabular-nums">
                  Attested {formatUsd(activeLead.attested_wage_usd)} · {formatWageLevel(activeLead.pw_wage_level, true)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const name = activeLead.display_name;
                    onRemoveLead(activeLead.id);
                    setActiveLeadId(null);
                    announce(`Removed ${name} from Outreach Board.`);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-sm border border-stroke-default px-2 text-xs font-medium text-signal-critical transition-colors hover:bg-tint-critical"
                >
                  <IconTrash />
                  <span>Remove</span>
                </button>
              </div>
            </div>

            <div className="p-4 text-xs">
              <h2 className="font-semibold text-ink-primary">Activity History</h2>
              <ul className="mt-2 divide-y divide-stroke-subtle border-t border-stroke-subtle">
                {activeLead.history.map((h, idx) => (
                  <li key={`${h.at}-${idx}`} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="text-ink-secondary">{h.action}</span>
                    <span className="tabular-nums shrink-0 text-[11px] text-ink-muted">{h.at.slice(0, 10)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </SheetDrawer>
    </div>
  );
}
