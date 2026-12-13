// The site-wide survey banner's settings (Admin › Survey). Kept in the
// Worker's own namespace (ALERT_KV), never in PICKEM_KV: it's site config,
// not pool data. The public route only ever sees an active survey.

export const SURVEY_KEY = "survey";

export interface SurveyConfig {
  // Changes whenever the link does. The banner remembers a dismissal by id,
  // so a new survey shows again for people who closed the last one, while
  // turning the same one off and on (or moving its end) doesn't.
  id: string;
  url: string;
  enabled: boolean;
  // When the banner stops showing on its own; null = until turned off.
  ends_at: string | null;
  updated_at: string;
}

export interface PublicSurvey {
  id: string;
  url: string;
  ends_at: string | null;
}

export interface SurveyInput {
  url: string;
  enabled: boolean;
  ends_at: string | null;
}

const MAX_URL_LENGTH = 500;

// Validates a PUT body. Returns the cleaned input, or a reason it's refused.
// The link goes straight into an href on every page, so only https.
export function parseSurveyInput(body: unknown): SurveyInput | string {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return "expected an object";
  }
  const { url, enabled, ends_at } = body as Record<string, unknown>;
  if (typeof enabled !== "boolean") return "enabled must be true or false";
  if (typeof url !== "string") return "url must be a string";
  const trimmed = url.trim();
  if (trimmed.length > MAX_URL_LENGTH) return "url is too long";
  if (trimmed !== "") {
    let parsed: URL;
    try {
      parsed = new URL(trimmed);
    } catch {
      return "url isn't a valid link";
    }
    if (parsed.protocol !== "https:") return "url must start with https://";
  } else if (enabled) {
    return "a survey can't be on without a link";
  }
  let end: string | null = null;
  if (ends_at !== null && ends_at !== undefined) {
    if (typeof ends_at !== "string") return "ends_at must be a time or null";
    const time = Date.parse(ends_at);
    if (Number.isNaN(time)) return "ends_at isn't a valid time";
    end = new Date(time).toISOString();
  }
  return { url: trimmed, enabled, ends_at: end };
}

export async function readSurvey(
  kv: KVNamespace
): Promise<SurveyConfig | null> {
  return kv.get<SurveyConfig>(SURVEY_KEY, "json");
}

export async function saveSurvey(
  kv: KVNamespace,
  input: SurveyInput,
  now: Date = new Date()
): Promise<SurveyConfig> {
  const current = await readSurvey(kv);
  const id =
    current && current.url === input.url
      ? current.id
      : `s${now.getTime().toString(36)}`;
  const config: SurveyConfig = {
    id,
    ...input,
    updated_at: now.toISOString(),
  };
  await kv.put(SURVEY_KEY, JSON.stringify(config));
  return config;
}

// What the public route serves: the survey while it's on, has a link and
// hasn't ended, else null.
export function activeSurvey(
  config: SurveyConfig | null,
  now: Date = new Date()
): PublicSurvey | null {
  if (!config || !config.enabled || !config.url) return null;
  if (config.ends_at && Date.parse(config.ends_at) <= now.getTime()) {
    return null;
  }
  return { id: config.id, url: config.url, ends_at: config.ends_at };
}
