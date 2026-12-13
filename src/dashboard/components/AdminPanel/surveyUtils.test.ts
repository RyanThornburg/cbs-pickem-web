import { SurveyConfig } from "../../types";
import {
  draftFromConfig,
  draftToInput,
  endWarning,
  fromLocalInput,
  sameAsSaved,
  surveyStatus,
  surveyStatusText,
  toLocalInput,
  urlProblem,
} from "./surveyUtils";

const CONFIG: SurveyConfig = {
  id: "2026-season",
  url: "https://forms.gle/abc",
  enabled: true,
  ends_at: "2027-01-18T04:59:00.000Z",
  updated_at: "2026-12-13T17:00:00.000Z",
};
const NOW = new Date("2026-12-13T18:00:00Z");

describe("local time field", () => {
  it("round-trips an ISO time through the field's value", () => {
    const local = toLocalInput(CONFIG.ends_at);
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(fromLocalInput(local)).toBe(CONFIG.ends_at);
  });

  it("treats empty or unreadable as no end", () => {
    expect(toLocalInput(null)).toBe("");
    expect(toLocalInput("soon")).toBe("");
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("soon")).toBeNull();
  });
});

describe("draft", () => {
  it("starts from the saved config, or empty and off", () => {
    expect(draftFromConfig(null)).toEqual({
      url: "",
      enabled: false,
      endsLocal: "",
    });
    expect(draftToInput(draftFromConfig(CONFIG))).toEqual({
      url: CONFIG.url,
      enabled: true,
      ends_at: CONFIG.ends_at,
    });
  });

  it("drops the end when turned off, and trims the link", () => {
    expect(
      draftToInput({
        url: " https://a.test ",
        enabled: false,
        endsLocal: "2027-01-17T23:59",
      })
    ).toEqual({ url: "https://a.test", enabled: false, ends_at: null });
  });

  it("knows when nothing changed", () => {
    const draft = draftFromConfig(CONFIG);
    expect(sameAsSaved(draft, CONFIG)).toBe(true);
    expect(sameAsSaved({ ...draft, enabled: false }, CONFIG)).toBe(false);
    expect(sameAsSaved({ ...draft, url: "https://b.test" }, CONFIG)).toBe(
      false
    );
    expect(sameAsSaved(draftFromConfig(null), null)).toBe(true);
  });
});

describe("urlProblem", () => {
  const base = { enabled: true, endsLocal: "" };
  it("needs an https link while on", () => {
    expect(urlProblem({ ...base, url: "" })).toBe("Add the survey's link");
    expect(urlProblem({ ...base, url: "forms.gle/x" })).toBe(
      "That isn't a full link (https://…)"
    );
    expect(urlProblem({ ...base, url: "http://a.test" })).toBe(
      "Use an https:// link"
    );
    expect(urlProblem({ ...base, url: "https://a.test" })).toBeNull();
  });
  it("lets an empty link be saved while off", () => {
    expect(urlProblem({ ...base, enabled: false, url: "" })).toBeNull();
  });
});

describe("endWarning", () => {
  it("warns about an end time that has passed, only while on", () => {
    const past = { url: "", enabled: true, endsLocal: "2020-01-01T00:00" };
    expect(endWarning(past, NOW)).toMatch(/passed/);
    expect(endWarning({ ...past, enabled: false }, NOW)).toBeNull();
    expect(
      endWarning({ ...past, endsLocal: toLocalInput(CONFIG.ends_at) }, NOW)
    ).toBeNull();
  });
});

describe("surveyStatus", () => {
  it("tells none, off, on and ended apart", () => {
    expect(surveyStatus(null, NOW)).toEqual({ kind: "none" });
    expect(surveyStatus({ ...CONFIG, enabled: false }, NOW)).toEqual({
      kind: "off",
    });
    expect(surveyStatus(CONFIG, NOW)).toEqual({
      kind: "on",
      until: CONFIG.ends_at,
    });
    expect(surveyStatus(CONFIG, new Date("2027-01-18T04:59:00Z")).kind).toBe(
      "ended"
    );
  });

  it("words each one", () => {
    expect(surveyStatusText({ kind: "none" })).toBe("No survey set up yet.");
    expect(surveyStatusText({ kind: "on", until: null })).toBe(
      "Showing on the site until you turn it off."
    );
    expect(surveyStatusText({ kind: "on", until: CONFIG.ends_at })).toMatch(
      /^Showing on the site until \w{3}, Jan 1[78], \d{1,2}:59 [AP]M\.$/
    );
  });
});
