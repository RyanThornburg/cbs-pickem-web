import { PublicSurvey } from "../../types";
import { parseCachedSurvey, shouldShowSurvey } from "./survey";

const survey: PublicSurvey = {
  id: "s1",
  url: "https://example.com/form",
  ends_at: "2027-01-18T05:00:00Z",
};

describe("shouldShowSurvey", () => {
  const before = new Date("2026-12-13T12:00:00Z");

  it("shows an open survey no one has dismissed", () => {
    expect(shouldShowSurvey(survey, null, before)).toBe(true);
  });

  it("hides once this survey is dismissed", () => {
    expect(shouldShowSurvey(survey, "s1", before)).toBe(false);
  });

  it("shows again for a new survey after an old one was dismissed", () => {
    expect(shouldShowSurvey(survey, "old", before)).toBe(true);
  });

  it("hides from the end time on", () => {
    expect(
      shouldShowSurvey(survey, null, new Date("2027-01-18T05:00:00Z"))
    ).toBe(false);
    expect(
      shouldShowSurvey(survey, null, new Date("2027-01-18T04:59:59Z"))
    ).toBe(true);
  });

  it("shows with no end time", () => {
    expect(shouldShowSurvey({ ...survey, ends_at: null }, null, before)).toBe(
      true
    );
  });

  it("hides with no survey or a bad end time", () => {
    expect(shouldShowSurvey(null, null, before)).toBe(false);
    expect(shouldShowSurvey({ ...survey, ends_at: "soon" }, null, before)).toBe(
      false
    );
  });
});

describe("parseCachedSurvey", () => {
  it("reads a cached survey back", () => {
    expect(parseCachedSurvey(JSON.stringify(survey))).toEqual(survey);
  });

  it("drops anything else", () => {
    expect(parseCachedSurvey(null)).toBeNull();
    expect(parseCachedSurvey("not json")).toBeNull();
    expect(parseCachedSurvey("null")).toBeNull();
    expect(
      parseCachedSurvey(JSON.stringify({ ...survey, url: "javascript:x" }))
    ).toBeNull();
    expect(parseCachedSurvey(JSON.stringify({ id: "s1" }))).toBeNull();
  });
});
