import { describe, it } from "vitest";
import assert from "node:assert/strict";
import worker from "./index.ts";
import {
  activeSurvey,
  parseSurveyInput,
  SURVEY_KEY,
  type SurveyConfig,
} from "./survey.ts";
import { accessToken, testEnv } from "./testHelpers.ts";

const ORIGIN = "https://morlocked.test";

const CONFIG: SurveyConfig = {
  id: "2026-season",
  url: "https://forms.gle/abc",
  enabled: true,
  ends_at: "2099-01-18T04:59:00.000Z",
  updated_at: "2026-12-13T17:00:00.000Z",
};

// In-memory KVs that store JSON as text, like the real ones. The survey
// lives in ALERT_KV; PICKEM_KV records any put so the tests can show it's
// never touched.
const setup = (survey: SurveyConfig | null = null) => {
  const alert = new Map<string, string>();
  if (survey) alert.set(SURVEY_KEY, JSON.stringify(survey));
  const pickemPuts: string[] = [];
  const kv = (store: Map<string, string>, puts?: string[]) => ({
    get: async (key: string) => {
      const value = store.get(key);
      return value === undefined ? null : JSON.parse(value);
    },
    put: async (key: string, value: string) => {
      puts?.push(key);
      store.set(key, value);
    },
  });
  const env = testEnv({
    ALERT_KV: kv(alert),
    PICKEM_KV: kv(new Map(), pickemPuts),
  });
  const call = async (
    path: string,
    init: RequestInit & { auth?: boolean } = {}
  ) => {
    const { auth = true, ...rest } = init;
    const headers = new Headers(rest.headers);
    if (auth) headers.set("cf-access-jwt-assertion", await accessToken());
    return worker.fetch(
      new Request(`${ORIGIN}${path}`, { ...rest, headers }) as Parameters<
        typeof worker.fetch
      >[0],
      env,
      {} as ExecutionContext
    );
  };
  const put = (body: unknown, headers: HeadersInit = {}) =>
    call("/api/admin/survey", {
      method: "PUT",
      body: JSON.stringify(body),
      headers: {
        origin: ORIGIN,
        "content-type": "application/json",
        ...headers,
      },
    });
  const stored = () => {
    const value = alert.get(SURVEY_KEY);
    return value === undefined ? undefined : JSON.parse(value);
  };
  return { call, put, stored, pickemPuts };
};

describe("public survey route", () => {
  it("serves an active survey's link, id and end, without auth", async () => {
    const { call } = setup(CONFIG);
    const response = await call("/api/survey", { auth: false });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=60");
    assert.deepEqual(await response.json(), {
      survey: {
        id: "2026-season",
        url: "https://forms.gle/abc",
        ends_at: "2099-01-18T04:59:00.000Z",
      },
    });
  });

  it("serves null with no survey, one turned off, or one that ended", async () => {
    for (const config of [
      null,
      { ...CONFIG, enabled: false },
      { ...CONFIG, ends_at: "2020-01-01T00:00:00.000Z" },
    ]) {
      const { call } = setup(config);
      const response = await call("/api/survey", { auth: false });
      assert.deepEqual(await response.json(), { survey: null });
    }
  });
});

describe("admin survey routes", () => {
  it("401s without a valid token, read or write", async () => {
    const { call } = setup(CONFIG);
    assert.equal(
      (await call("/api/admin/survey", { auth: false })).status,
      401
    );
    assert.equal(
      (
        await call("/api/admin/survey", {
          auth: false,
          method: "PUT",
          body: "{}",
          headers: { origin: ORIGIN, "content-type": "application/json" },
        })
      ).status,
      401
    );
  });

  it("shows the admin the whole config, turned off ones included", async () => {
    const off = { ...CONFIG, enabled: false };
    const { call } = setup(off);
    const response = await call("/api/admin/survey");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { survey: off });
  });

  it("saves into ALERT_KV, never PICKEM_KV, and answers with what's stored", async () => {
    const { put, stored, pickemPuts } = setup();
    const response = await put({
      url: " https://forms.gle/new ",
      enabled: true,
      ends_at: "2027-01-17T23:59:00-05:00",
    });
    assert.equal(response.status, 200);
    const { survey } = (await response.json()) as { survey: SurveyConfig };
    assert.equal(survey.url, "https://forms.gle/new");
    assert.equal(survey.enabled, true);
    assert.equal(survey.ends_at, "2027-01-18T04:59:00.000Z");
    assert.match(survey.id, /^s[0-9a-z]+$/);
    assert.deepEqual(stored(), survey);
    assert.deepEqual(pickemPuts, []);
  });

  it("keeps the id when the link stays the same, and changes it with a new link", async () => {
    const { put } = setup(CONFIG);
    const same = (await (
      await put({ url: CONFIG.url, enabled: false, ends_at: null })
    ).json()) as { survey: SurveyConfig };
    assert.equal(same.survey.id, "2026-season");
    assert.equal(same.survey.ends_at, null);
    const changed = (await (
      await put({
        url: "https://forms.gle/other",
        enabled: true,
        ends_at: null,
      })
    ).json()) as { survey: SurveyConfig };
    assert.notEqual(changed.survey.id, "2026-season");
  });

  it("refuses a write from another origin, or without JSON", async () => {
    const { put, call, stored } = setup(CONFIG);
    const body = { url: "https://forms.gle/x", enabled: true, ends_at: null };
    assert.equal(
      (await put(body, { origin: "https://evil.test" })).status,
      403
    );
    assert.equal(
      (
        await call("/api/admin/survey", {
          method: "PUT",
          body: JSON.stringify(body),
          headers: { origin: ORIGIN, "content-type": "text/plain" },
        })
      ).status,
      415
    );
    assert.deepEqual(stored(), CONFIG);
  });

  it("400s a bad body without saving", async () => {
    const { put, stored } = setup(CONFIG);
    const response = await put({
      url: "javascript:alert(1)",
      enabled: true,
      ends_at: null,
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: "url must start with https://",
    });
    assert.deepEqual(stored(), CONFIG);
  });

  it("404s other methods", async () => {
    const { call } = setup(CONFIG);
    assert.equal(
      (await call("/api/admin/survey", { method: "DELETE" })).status,
      404
    );
  });
});

describe("parseSurveyInput", () => {
  it("accepts a link with no end, and a turned-off survey with no link", () => {
    assert.deepEqual(
      parseSurveyInput({ url: "https://a.test/f", enabled: true }),
      { url: "https://a.test/f", enabled: true, ends_at: null }
    );
    assert.deepEqual(
      parseSurveyInput({ url: "", enabled: false, ends_at: null }),
      { url: "", enabled: false, ends_at: null }
    );
  });

  it("refuses what it can't use", () => {
    const cases: [unknown, string][] = [
      [null, "expected an object"],
      [[], "expected an object"],
      [{ url: "https://a.test" }, "enabled must be true or false"],
      [{ url: 5, enabled: true }, "url must be a string"],
      [{ url: "", enabled: true }, "a survey can't be on without a link"],
      [{ url: "not a link", enabled: false }, "url isn't a valid link"],
      [{ url: "http://a.test", enabled: true }, "url must start with https://"],
      [
        { url: `https://a.test/${"x".repeat(500)}`, enabled: true },
        "url is too long",
      ],
      [
        { url: "https://a.test", enabled: true, ends_at: 5 },
        "ends_at must be a time or null",
      ],
      [
        { url: "https://a.test", enabled: true, ends_at: "soon" },
        "ends_at isn't a valid time",
      ],
    ];
    for (const [body, reason] of cases) {
      assert.equal(parseSurveyInput(body), reason, JSON.stringify(body));
    }
  });
});

describe("activeSurvey", () => {
  const now = new Date("2027-01-18T04:58:00Z");
  it("shows until the end time, then stops", () => {
    assert.ok(activeSurvey(CONFIG, now));
    assert.equal(
      activeSurvey({ ...CONFIG, ends_at: "2027-01-18T04:58:00.000Z" }, now),
      null
    );
  });
  it("shows with no end time while on", () => {
    assert.ok(activeSurvey({ ...CONFIG, ends_at: null }, now));
  });
});
