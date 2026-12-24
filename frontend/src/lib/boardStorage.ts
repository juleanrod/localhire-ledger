import type { OutreachStage, TrackedLead } from "./types";

const STORAGE_KEY = "localhire_board_v1";

interface BoardEnvelope {
  version: 1;
  items: TrackedLead[];
}

export function loadTrackedLeads(): TrackedLead[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<BoardEnvelope>;
    if (parsed.version !== 1 || !Array.isArray(parsed.items)) return [];
    return parsed.items;
  } catch {
    return [];
  }
}

export function saveTrackedLeads(items: TrackedLead[]): void {
  const payload: BoardEnvelope = { version: 1, items };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export function createLeadFromInput(
  input: Omit<TrackedLead, "id" | "stage" | "notes" | "created_at" | "updated_at" | "history">,
): TrackedLead {
  const now = new Date().toISOString();
  return {
    ...input,
    id: input.legal_entity_id,
    stage: "saved",
    notes: "",
    created_at: now,
    updated_at: now,
    history: [{ at: now, action: "Saved from Triage Cockpit" }],
  };
}

export function transitionLeadStage(lead: TrackedLead, nextStage: OutreachStage): TrackedLead {
  if (lead.stage === nextStage) return lead;
  const now = new Date().toISOString();
  return {
    ...lead,
    stage: nextStage,
    updated_at: now,
    history: [{ at: now, action: `Moved stage from ${lead.stage} to ${nextStage}` }, ...lead.history],
  };
}

export function exportLeadsJson(items: TrackedLead[]): string {
  return JSON.stringify({ version: 1, exported_at: new Date().toISOString(), items }, null, 2);
}

export function parseImportedLeadsJson(rawText: string): TrackedLead[] {
  const parsed = JSON.parse(rawText) as Partial<BoardEnvelope>;
  if (parsed.version !== 1 || !Array.isArray(parsed.items)) {
    throw new Error("Invalid LocalHire board JSON format (expected version 1).");
  }
  const validStages = new Set<string>(["saved", "applied", "interviewing", "outcome"]);
  return parsed.items.filter(
    (item): item is TrackedLead =>
      Boolean(item && typeof item.legal_entity_id === "string" && typeof item.display_name === "string" && validStages.has(item.stage)),
  );
}
