import { PublicSurvey } from "../../types";

// The survey banner's rules. The survey itself (link, on/off, end time) is
// set on Admin › Survey and served by /api/survey.

// In sessionStorage: a dismissal lasts for this visit only.
export const SURVEY_DISMISSED_KEY = "surveyDismissed";
// The last survey /api/survey served, so the banner can show on first paint
// instead of pushing the header down when the request lands.
export const SURVEY_CACHE_KEY = "surveyCache";

export function shouldShowSurvey(
  survey: PublicSurvey | null,
  dismissedId: string | null,
  now: Date
): boolean {
  if (!survey) return false;
  if (dismissedId === survey.id) return false;
  if (survey.ends_at === null) return true;
  const ends = Date.parse(survey.ends_at);
  if (Number.isNaN(ends)) return false;
  return now.getTime() < ends;
}

// Reads the cached survey, dropping anything that isn't one.
export function parseCachedSurvey(raw: string | null): PublicSurvey | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PublicSurvey> | null;
    if (
      value &&
      typeof value.id === "string" &&
      typeof value.url === "string" &&
      value.url.startsWith("https://") &&
      (value.ends_at === null || typeof value.ends_at === "string")
    ) {
      return { id: value.id, url: value.url, ends_at: value.ends_at };
    }
  } catch {
    // Not JSON.
  }
  return null;
}
