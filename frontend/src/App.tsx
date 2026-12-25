import { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "./components/AppShell";
import { CommandPalette } from "./components/CommandPalette";
import { FieldManualDrawer } from "./components/FieldManualDrawer";
import { MethodologyModal } from "./components/MethodologyModal";
import { LiveAnnouncerProvider, useAnnouncer } from "./components/primitives/LiveAnnouncer";
import { WorkerRightsDrawer } from "./components/WorkerRightsDrawer";
import { DEFAULT_FILTERS, fetchMeta, readFiltersFromUrl, writeFiltersToUrl } from "./lib/api";
import { createLeadFromInput, loadTrackedLeads, saveTrackedLeads, transitionLeadStage } from "./lib/boardStorage";
import type { ManualTermId } from "./lib/fieldManual";
import type {
  EmployerDossier,
  EmployerSummary,
  FilterState,
  OutreachStage,
  SnapshotMeta,
  TrackedLead,
  ViewKey,
} from "./lib/types";
import { FilingLedger } from "./views/FilingLedger";
import { OutreachBoard } from "./views/OutreachBoard";
import { TriageCockpit } from "./views/TriageCockpit";

export type ActiveOverlay =
  | { kind: "none" }
  | { kind: "palette" }
  | { kind: "manual"; termId: ManualTermId | null }
  | { kind: "rights" }
  | { kind: "methodology" }
  | { kind: "lead"; leadId: string };

function initialViewFromPath(): ViewKey {
  const p = window.location.pathname;
  if (p.startsWith("/board")) return "board";
  if (p.startsWith("/ledger")) return "ledger";
  return "triage";
}

function LocalHireAppInner() {
  const announce = useAnnouncer();
  const [activeView, setActiveView] = useState<ViewKey>(initialViewFromPath);
  const [filters, setFilters] = useState<FilterState>(readFiltersFromUrl);
  const [selectedEmployerId, setSelectedEmployerId] = useState<string | null>(null);
  const [meta, setMeta] = useState<SnapshotMeta | null>(null);
  const [triageTotal, setTriageTotal] = useState<number | null>(null);
  const [leads, setLeads] = useState<TrackedLead[]>(loadTrackedLeads);

  // Single mutually-exclusive overlay state guarantees modals never nest
  const [overlay, setOverlay] = useState<ActiveOverlay>({ kind: "none" });

  const closeOverlay = useCallback(() => setOverlay({ kind: "none" }), []);
  const openPalette = useCallback(() => setOverlay({ kind: "palette" }), []);
  const openFieldManual = useCallback((termId?: ManualTermId) => {
    setOverlay({ kind: "manual", termId: termId ?? null });
  }, []);
  const openWorkerRights = useCallback(() => setOverlay({ kind: "rights" }), []);
  const openMethodology = useCallback(() => setOverlay({ kind: "methodology" }), []);
  const openLeadDrawer = useCallback((leadId: string) => setOverlay({ kind: "lead", leadId }), []);

  const trackedIds = useMemo(() => new Set(leads.map((l) => l.legal_entity_id)), [leads]);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchMeta(ctrl.signal)
      .then((m) => setMeta(m))
      .catch(() => {});
    return () => ctrl.abort();
  }, []);

  useEffect(() => {
    writeFiltersToUrl(filters);
  }, [filters]);

  useEffect(() => {
    saveTrackedLeads(leads);
  }, [leads]);

  const navigateView = useCallback((next: ViewKey) => {
    setActiveView(next);
    setOverlay({ kind: "none" });
    const targetPath = next === "triage" ? "/" : `/${next}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, "", `${targetPath}${window.location.search}`);
    }
  }, []);

  const patchFilters = useCallback((patch: Partial<FilterState>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    announce("Filters reset to Direct Employers.");
  }, [announce]);

  const toggleTrackFromSummary = useCallback(
    (emp: EmployerSummary) => {
      setLeads((prev) => {
        if (prev.some((l) => l.legal_entity_id === emp.legal_entity_id)) {
          announce(`Removed ${emp.display_name} from My Outreach.`);
          return prev.filter((l) => l.legal_entity_id !== emp.legal_entity_id);
        }
        const searchQ = emp.corporate_domain
          ? `site:${emp.corporate_domain} careers`
          : `"${emp.display_name}" careers`;
        const lead = createLeadFromInput({
          legal_entity_id: emp.legal_entity_id,
          display_name: emp.display_name,
          corporate_domain: emp.corporate_domain,
          poc_name: emp.poc_name,
          poc_email: emp.poc_email,
          poc_phone: emp.poc_phone,
          target_role: emp.sample_job_titles[0] ?? "Specialty Occupation",
          location_label: emp.sample_worksite_cities[0] ?? emp.hq_state ?? "United States",
          attested_wage_usd: emp.median_offered_wage_usd,
          pw_wage_level: "UNSPECIFIED",
          direct_employer_score: emp.direct_employer_score,
          careers_url: `https://www.google.com/search?q=${encodeURIComponent(searchQ)}`,
        });
        announce(`Saved ${emp.display_name} to My Outreach.`);
        return [lead, ...prev];
      });
    },
    [announce],
  );

  const toggleTrackFromDossier = useCallback(
    (dossier: EmployerDossier) => {
      setLeads((prev) => {
        if (prev.some((l) => l.legal_entity_id === dossier.legal_entity_id)) {
          announce(`Removed ${dossier.display_name} from My Outreach.`);
          return prev.filter((l) => l.legal_entity_id !== dossier.legal_entity_id);
        }
        const lead = createLeadFromInput({
          legal_entity_id: dossier.legal_entity_id,
          display_name: dossier.display_name,
          corporate_domain: dossier.corporate_domain,
          poc_name: dossier.poc_name,
          poc_email: dossier.poc_email,
          poc_phone: dossier.poc_phone,
          target_role: dossier.local_talent_brief.role_title,
          location_label: dossier.local_talent_brief.location_label,
          attested_wage_usd: dossier.local_talent_brief.attested_wage_usd,
          pw_wage_level: dossier.local_talent_brief.pw_wage_level,
          direct_employer_score: dossier.direct_employer_score,
          careers_url: dossier.careers_links.official_careers_search_url,
        });
        announce(`Saved ${dossier.display_name} to My Outreach.`);
        return [lead, ...prev];
      });
    },
    [announce],
  );

  const moveLeadStage = useCallback((id: string, nextStage: OutreachStage) => {
    setLeads((prev) => prev.map((l) => (l.id === id ? transitionLeadStage(l, nextStage) : l)));
  }, []);

  const updateLead = useCallback((id: string, patch: Partial<Pick<TrackedLead, "notes" | "target_role">>) => {
    const now = new Date().toISOString();
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch, updated_at: now } : l)));
  }, []);

  const removeLead = useCallback((id: string) => {
    setLeads((prev) => prev.filter((l) => l.id !== id));
    setOverlay((cur) => (cur.kind === "lead" && cur.leadId === id ? { kind: "none" } : cur));
  }, []);

  return (
    <AppShell
      activeView={activeView}
      onSelectView={navigateView}
      meta={meta}
      triageCount={triageTotal}
      boardCount={leads.length}
      onOpenCommandPalette={openPalette}
      onOpenFieldManual={openFieldManual}
      onOpenWorkerRights={openWorkerRights}
      onOpenMethodology={openMethodology}
    >
      {activeView === "triage" && (
        <TriageCockpit
          filters={filters}
          onChangeFilters={patchFilters}
          onResetFilters={resetFilters}
          selectedEmployerId={selectedEmployerId}
          onSelectEmployerId={setSelectedEmployerId}
          trackedIds={trackedIds}
          onToggleTrackFromSummary={toggleTrackFromSummary}
          onToggleTrackFromDossier={toggleTrackFromDossier}
          onInspectInLedger={(empId) => {
            patchFilters({ employerId: empId });
            navigateView("ledger");
          }}
          onOpenFieldManual={openFieldManual}
          onOpenWorkerRights={openWorkerRights}
          onTotalCountChange={setTriageTotal}
        />
      )}

      {activeView === "board" && (
        <OutreachBoard
          leads={leads}
          activeLeadId={overlay.kind === "lead" ? overlay.leadId : null}
          onOpenLead={openLeadDrawer}
          onCloseLead={closeOverlay}
          onMoveStage={moveLeadStage}
          onUpdateLead={updateLead}
          onRemoveLead={removeLead}
          onReplaceAllLeads={setLeads}
          onOpenWorkerRights={openWorkerRights}
        />
      )}

      {activeView === "ledger" && (
        <FilingLedger
          filters={filters}
          onChangeFilters={patchFilters}
          onResetFilters={resetFilters}
          onSelectEmployerInTriage={(empId) => {
            setSelectedEmployerId(empId);
            navigateView("triage");
          }}
          onOpenFieldManual={openFieldManual}
        />
      )}

      <CommandPalette
        open={overlay.kind === "palette"}
        onClose={closeOverlay}
        filters={filters}
        onNavigateView={navigateView}
        onApplyFilterPatch={patchFilters}
        onSelectEmployer={setSelectedEmployerId}
        onOpenFieldManual={openFieldManual}
        onOpenWorkerRights={openWorkerRights}
        onOpenMethodology={openMethodology}
      />

      <FieldManualDrawer
        open={overlay.kind === "manual"}
        activeTermId={overlay.kind === "manual" ? overlay.termId : null}
        onClose={closeOverlay}
        onOpenWorkerRights={openWorkerRights}
        meta={meta}
      />

      <WorkerRightsDrawer open={overlay.kind === "rights"} onClose={closeOverlay} />

      <MethodologyModal
        open={overlay.kind === "methodology"}
        onClose={closeOverlay}
        onOpenFieldManual={openFieldManual}
        meta={meta}
      />
    </AppShell>
  );
}

export default function App() {
  return (
    <LiveAnnouncerProvider>
      <LocalHireAppInner />
    </LiveAnnouncerProvider>
  );
}
