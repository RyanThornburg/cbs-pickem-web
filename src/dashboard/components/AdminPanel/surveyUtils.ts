import { SurveyConfig, SurveyInput } from "../../types";

// Admin › Survey's form logic (SurveyView.tsx). The end time is edited in
// a datetime-local field, which is the browser's own time zone.

export type SurveyDraft = {
  url: string;
  enabled: boolean;
  // "2027-01-17T23:59", local time; "" = no end.
  endsLocal: string;
};

const pad = (n: number) => String(n).padStart(2, "0");

// ISO time -> the datetime-local field's value, in local time.
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// The field's value -> an ISO time; null when empty or unreadable.
export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export const draftFromConfig = (config: SurveyConfig | null): SurveyDraft => ({
  url: config?.url ?? "",
  enabled: config?.enabled ?? false,
  endsLocal: toLocalInput(config?.ends_at ?? null),
});

export const draftToInput = (draft: SurveyDraft): SurveyInput => ({
  url: draft.url.trim(),
  enabled: draft.enabled,
  // The end only matters while it's on; turning it off clears it.
  ends_at: draft.enabled ? fromLocalInput(draft.endsLocal) : null,
});

// The same check the Worker makes, so the Save button can say why first.
export function urlProblem(draft: SurveyDraft): string | null {
  const url = draft.url.trim();
  if (url === "") return draft.enabled ? "Add the survey's link" : null;
  try {
    if (new URL(url).protocol !== "https:") return "Use an https:// link";
  } catch {
    return "That isn't a full link (https://…)";
  }
  return null;
}

// Not an error, a heads-up: an end time that has passed saves fine, but the
// banner won't show.
export function endWarning(draft: SurveyDraft, now: Date): string | null {
  if (!draft.enabled) return null;
  const end = fromLocalInput(draft.endsLocal);
  if (end && Date.parse(end) <= now.getTime()) {
    return "That time has passed, so the banner won't show.";
  }
  return null;
}

export function sameAsSaved(
  draft: SurveyDraft,
  config: SurveyConfig | null
): boolean {
  const a = draftToInput(draft);
  const b = draftToInput(draftFromConfig(config));
  return a.url === b.url && a.enabled === b.enabled && a.ends_at === b.ends_at;
}

// "Sun, Jan 17, 11:59 PM", in local time.
export const formatEnd = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export type SurveyStatus =
  | { kind: "none" }
  | { kind: "off" }
  | { kind: "on"; until: string | null }
  | { kind: "ended"; at: string };

export function surveyStatus(
  config: SurveyConfig | null,
  now: Date
): SurveyStatus {
  if (!config || (!config.url && !config.enabled)) return { kind: "none" };
  if (!config.enabled) return { kind: "off" };
  if (config.ends_at && Date.parse(config.ends_at) <= now.getTime()) {
    return { kind: "ended", at: config.ends_at };
  }
  return { kind: "on", until: config.ends_at };
}

export function surveyStatusText(status: SurveyStatus): string {
  switch (status.kind) {
    case "none":
      return "No survey set up yet.";
    case "off":
      return "The banner is off.";
    case "ended":
      return `The banner ended ${formatEnd(status.at)}.`;
    case "on":
      return status.until
        ? `Showing on the site until ${formatEnd(status.until)}.`
        : "Showing on the site until you turn it off.";
  }
}

// "EST", for the end time's label.
export function localZoneName(at: Date = new Date()): string {
  const part = new Intl.DateTimeFormat("en-US", { timeZoneName: "short" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName");
  return part?.value ?? "local time";
}
