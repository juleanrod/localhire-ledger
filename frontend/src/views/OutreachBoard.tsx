import React, { useId, useRef, useState } from "react";
import { Button, buttonStyles } from "../components/primitives/Button";
import { ClickableRow } from "../components/primitives/ClickableRow";
import {
  IconArrowRight,
  IconCopy,
  IconDownload,
  IconExternalLink,
  IconMail,
  IconPhone,
  IconShield,
  IconTrash,
} from "../components/primitives/Icons";
import { useAnnouncer } from "../components/primitives/LiveAnnouncer";
import { SectionHeader } from "../components/primitives/SectionHeader";
import { SheetDrawer } from "../components/primitives/SheetDrawer";
import { TopLayerSelect } from "../components/primitives/TopLayerSelect";
import { exportLeadsJson, parseImportedLeadsJson } from "../lib/boardStorage";
import {
  formatUsd,
  formatWageLevel,
  OUTREACH_STAGE_LABELS,
  OUTREACH_STAGES,
} from "../lib/discourse";
import type { OutreachStage, TrackedLead } from "../lib/types";

interface OutreachBoardProps {
  leads: TrackedLead[];
  activeLeadId: string | null;
  onOpenLead: (leadId: string) => void;
  onCloseLead: () => void;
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
  activeLeadId,
  onOpenLead,
  onCloseLead,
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
    announce(`Exported ${leads.length} tracked companies.`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const imported = parseImportedLeadsJson(text);
      onReplaceAllLeads(imported);
      announce(`Imported ${imported.length} tracked companies.`);
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : "Failed to import backup file.");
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stroke-subtle pb-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
          <span>Saved in this browser</span>
          <span className="tabular-nums font-semibold text-ink-primary">{leads.length} tracked</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="md" onClick={onOpenWorkerRights}>
            <IconShield />
            <span>Report Violations</span>
          </Button>
          <Button size="md" onClick={handleExport} disabled={leads.length === 0}>
            <IconDownload />
            <span>Export Backup</span>
          </Button>
          <Button size="md" onClick={() => fileInputRef.current?.click()}>
            Import Backup
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="visually-hidden"
            aria-label="Import Outreach Tracker JSON backup"
          />
        </div>
      </div>

      {importError && (
        <div role="alert" className="rounded-sm border border-stroke-default bg-tint-critical px-3 py-2 text-xs text-signal-critical">
          {importError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {OUTREACH_STAGES.map((stage) => {
          const colItems = leads.filter((l) => l.stage === stage);
          return (
            <section
              key={stage}
              aria-label={`${OUTREACH_STAGE_LABELS[stage]} stage`}
              className="flex flex-col rounded-sm border border-stroke-default bg-surface-2 fc-surface"
            >
              <div className="flex h-9 items-center justify-between border-b border-stroke-subtle px-3 text-xs">
                <h2 className="font-semibold text-ink-primary">{OUTREACH_STAGE_LABELS[stage]}</h2>
                <span className="tabular-nums text-xs text-ink-muted">{colItems.length}</span>
              </div>

              <div className="max-h-[calc(100dvh-14rem)] overflow-y-auto divide-y divide-stroke-subtle bg-surface-1">
                {colItems.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-ink-muted">None in {OUTREACH_STAGE_LABELS[stage]}.</p>
                ) : (
                  colItems.map((lead) => {
                    const next = nextStageOf(lead.stage);
                    return (
                      <ClickableRow key={lead.id} as="article" className="flex items-start justify-between gap-2 px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenLead(lead.id)}
                          className="row-primary-action min-w-0 flex-1 text-left"
                        >
                          <div className="truncate text-xs font-semibold text-ink-primary">{lead.display_name}</div>
                          <div className="mt-1 flex items-center gap-2 truncate text-xs text-ink-muted">
                            <span className="min-w-0 truncate text-ink-secondary">{lead.target_role}</span>
                            <span className="tabular-nums shrink-0">{formatUsd(lead.attested_wage_usd)}</span>
                          </div>
                        </button>

                        {next && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Move ${lead.display_name} to ${OUTREACH_STAGE_LABELS[next]}`}
                            onClick={() => {
                              onMoveStage(lead.id, next);
                              announce(`Moved ${lead.display_name} to ${OUTREACH_STAGE_LABELS[next]}.`);
                            }}
                          >
                            <IconArrowRight />
                          </Button>
                        )}
                      </ClickableRow>
                    );
                  })
                )}
              </div>
            </section>
          );
        })}
      </div>

      {/* Controlled via App.tsx single ActiveOverlay state (never nests with other dialogs) */}
      <SheetDrawer
        open={activeLead !== null}
        onClose={onCloseLead}
        title={activeLead?.display_name ?? "Company Notes"}
        subtitle={activeLead ? `${activeLead.location_label}, Score ${activeLead.direct_employer_score}/100` : undefined}
      >
        {activeLead && (
          <>
            <div className="space-y-3 p-4 text-xs">
              <div className="flex flex-wrap items-end justify-between gap-2">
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
                <div className="flex flex-wrap items-center gap-2">
                  {activeLead.poc_email && (
                    <a
                      href={`mailto:${encodeURIComponent(activeLead.poc_email)}?subject=${encodeURIComponent(`Local U.S. Applicant - ${activeLead.target_role} (${activeLead.location_label})`)}`}
                      className={buttonStyles({ variant: "primary", size: "md" })}
                    >
                      <IconMail />
                      <span>Email Contact</span>
                    </a>
                  )}
                  <a
                    href={activeLead.careers_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={buttonStyles({ variant: "secondary", size: "md" })}
                  >
                    <span>Search Careers Page</span>
                    <IconExternalLink />
                  </a>
                </div>
              </div>

              {(activeLead.poc_email || activeLead.poc_phone) && (
                <div className="rounded-sm border border-stroke-subtle bg-surface-2 p-2.5 text-xs">
                  <div className="font-semibold text-ink-primary">
                    {activeLead.poc_name ?? "DOL Filing Contact"}
                  </div>
                  {activeLead.poc_email && (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-accent-navy break-all">{activeLead.poc_email}</span>
                      <Button
                        size="sm"
                        onClick={() => {
                          navigator.clipboard
                            .writeText(activeLead.poc_email!)
                            .then(() => announce(`Copied ${activeLead.poc_email}.`))
                            .catch(() => {});
                        }}
                      >
                        <IconCopy className="h-3 w-3" />
                        <span>Copy Email</span>
                      </Button>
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
                  Notes
                </label>
                <textarea
                  id={notesInputId}
                  rows={5}
                  value={activeLead.notes}
                  onChange={(e) => onUpdateLead(activeLead.id, { notes: e.target.value })}
                  placeholder="Add application links, dates, or contact notes..."
                  className="mt-1 w-full rounded-sm border border-stroke-default bg-surface-1 p-2.5 text-xs text-ink-primary"
                />
              </div>

              <div className="flex items-center justify-between text-xs text-ink-muted">
                <span className="tabular-nums">
                  {formatUsd(activeLead.attested_wage_usd)}, {formatWageLevel(activeLead.pw_wage_level, true)}
                </span>
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    const name = activeLead.display_name;
                    onRemoveLead(activeLead.id);
                    announce(`Removed ${name} from My Outreach.`);
                  }}
                >
                  <IconTrash />
                  <span>Remove Company</span>
                </Button>
              </div>
            </div>

            <div className="p-4 text-xs">
              <SectionHeader as="h2" title="Activity History" />
              <ul className="mt-2 divide-y divide-stroke-subtle border-t border-stroke-subtle">
                {activeLead.history.map((h, idx) => (
                  <li key={`${h.at}-${idx}`} className="flex items-center justify-between gap-2 py-1.5">
                    <span className="text-ink-secondary">{h.action}</span>
                    <span className="tabular-nums shrink-0 text-xs text-ink-muted">{h.at.slice(0, 10)}</span>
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
