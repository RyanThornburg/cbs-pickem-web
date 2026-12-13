import { shouldShowSurvey, type Survey } from "./survey";

const survey: Survey = {
  id: "s1",
  url: "https://example.com/form",
  endsAt: "2027-01-18T05:00:00Z",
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

  it("hides with no survey or a bad end time", () => {
    expect(shouldShowSurvey(null, null, before)).toBe(false);
    expect(shouldShowSurvey({ ...survey, endsAt: "soon" }, null, before)).toBe(
      false
    );
  });
});
