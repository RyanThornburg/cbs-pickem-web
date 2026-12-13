import { fetchJson } from "../../api/pickemApi";
import { PublicSurvey, SurveyConfig, SurveyInput } from "../types";
import { adminFetch, AdminUnauthorizedError } from "./GetAdminStatus";

// The survey banner's settings. One-shot fetches: the banner asks once per
// page load, and Admin › Survey once when opened and on each save.

export const GetActiveSurvey = async (): Promise<PublicSurvey | null> =>
  (await fetchJson<{ survey: PublicSurvey | null }>("/api/survey")).survey;

const readConfig = async (response: Response): Promise<SurveyConfig | null> => {
  if (response.type === "opaqueredirect" || response.status === 401) {
    throw new AdminUnauthorizedError("Admin session missing or expired");
  }
  if (!response.ok) {
    let reason = `responded with ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) reason = body.error;
    } catch {
      // Not JSON: keep the status.
    }
    throw new Error(reason);
  }
  return ((await response.json()) as { survey: SurveyConfig | null }).survey;
};

export const GetSurveyConfig = async (): Promise<SurveyConfig | null> =>
  readConfig(await adminFetch("/api/admin/survey"));

export const SaveSurveyConfig = async (
  input: SurveyInput
): Promise<SurveyConfig | null> =>
  readConfig(
    await adminFetch("/api/admin/survey", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    })
  );
