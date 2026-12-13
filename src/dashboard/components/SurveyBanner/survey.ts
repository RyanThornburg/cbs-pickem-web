// The survey the site-wide banner links to. To run a new one, give it a new
// `id` (a dismissal is remembered per id, so the new one shows again for
// everyone) and a new `endsAt`; the banner hides itself after that.
export type Survey = {
  id: string;
  url: string;
  endsAt: string; // ISO time; the banner shows until this moment
};

// Open through the season's end and a couple of weeks after week 18, so the
// answers are in before next season's signups. Ends Sun Jan 17, 2027 at
// midnight ET.
export const SURVEY: Survey | null = {
  id: "2026-season",
  url: "https://forms.gle/7ik7HUdLcb8dbvzVA",
  endsAt: "2027-01-18T05:00:00Z",
};

export const SURVEY_DISMISSED_KEY = "surveyDismissed";

export function shouldShowSurvey(
  survey: Survey | null,
  dismissedId: string | null,
  now: Date
): boolean {
  if (!survey) return false;
  if (dismissedId === survey.id) return false;
  const ends = Date.parse(survey.endsAt);
  if (Number.isNaN(ends)) return false;
  return now.getTime() < ends;
}
