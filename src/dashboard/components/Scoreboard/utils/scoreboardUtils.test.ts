import { Game, GameStatus, Possession, ScoringPlay } from "../../../types";
import {
  conversionLabel,
  lastScoreNote,
  getBallSpot,
  formatPts,
  getCover,
  getGameHighlight,
  getPickState,
  groupGames,
  hasBall,
  highlightBorder,
  pickDeadline,
  pickStateText,
  pickTally,
  picksRevealed,
  sideLine,
  swingToFlip,
  teamLineText,
  userPickSide,
  yourPicks,
} from "./scoreboardUtils";

const game = (overrides: Partial<Game> = {}): Game => ({
  game_id: 1,
  home_team: { id: 10, abbr: "TB" },
  away_team: { id: 20, abbr: "MIN" },
  status: GameStatus.Inprogress,
  home_score: 0,
  away_score: 0,
  game_time: 0,
  cbs_spread: -3.5, // TB favored by 3.5
  picks: { home: [{ id: "1", name: "Home Picker" }], away: [] },
  ...overrides,
});

describe("getCover / swingToFlip", () => {
  it("has no cover before kickoff", () => {
    expect(getCover(game({ status: GameStatus.Scheduled }))).toBeNull();
  });

  it("uses the home line: home + spread - away", () => {
    expect(getCover(game({ home_score: 7, away_score: 0 }))).toMatchObject({
      side: "home",
      by: 3.5,
    });
    expect(getCover(game({ home_score: 3, away_score: 0 }))).toMatchObject({
      side: "away",
      by: 0.5,
    });
    expect(
      getCover(game({ cbs_spread: -3, home_score: 3, away_score: 0 }))
    ).toMatchObject({ side: null });
  });

  it("needs one extra point to flip a whole-number margin (push first)", () => {
    expect(swingToFlip(2.5)).toBe(3);
    expect(swingToFlip(3)).toBe(4);
  });
});

describe("formatPts / pickStateText", () => {
  it("writes half points as ½", () => {
    expect(formatPts(0.5)).toBe("½");
    expect(formatPts(3.5)).toBe("3½");
    expect(formatPts(7)).toBe("7");
    expect(formatPts(0)).toBe("0");
  });

  it("names the margin for the picked side", () => {
    // TB −3.5: up 7–0 covers by 3.5
    const up = game({ home_score: 7, away_score: 0 });
    expect(pickStateText(up, "home")).toEqual({
      full: "Covering by 3½",
      short: "by 3½",
    });
    // MIN needs 4 to take the cover back
    expect(pickStateText(up, "away")).toEqual({
      full: "Needs 4 to cover",
      short: "needs 4",
    });
  });

  it("counts the push on a whole-number line", () => {
    // TB −3, up 6–0: MIN is 3 short, so 3 only pushes and it takes 4
    const g = game({ cbs_spread: -3, home_score: 6, away_score: 0 });
    expect(pickStateText(g, "away").full).toBe("Needs 4 to cover");
  });

  it("says won/lost by the margin once final", () => {
    const g = game({ status: GameStatus.Final, home_score: 3, away_score: 0 });
    expect(pickStateText(g, "away").full).toBe("Won by ½");
    expect(pickStateText(g, "home").full).toBe("Lost by ½");
  });
});

describe("getGameHighlight / highlightBorder", () => {
  const live = (
    quarter: number,
    time_remaining: string,
    is_red_zone = false
  ) => ({
    quarter,
    time_remaining,
    is_red_zone,
  });

  it("is not close before the 3rd quarter", () => {
    const h = getGameHighlight(
      game({ home_score: 7, away_score: 7, live: live(2, "5:00") })
    );
    expect(h.close).toBe(false);
  });

  it("is close in the 2nd half within one score, ending late in the 4th", () => {
    const close = getGameHighlight(
      game({ home_score: 10, away_score: 7, live: live(3, "8:00") })
    );
    expect(close).toMatchObject({ close: true, ending: false });

    const ending = getGameHighlight(
      game({ home_score: 10, away_score: 7, live: live(4, "4:59") })
    );
    expect(ending).toMatchObject({ close: true, ending: true });
  });

  it("is not close when the cover is more than one score away", () => {
    const h = getGameHighlight(
      game({ home_score: 28, away_score: 7, live: live(4, "2:00") })
    );
    expect(h.close).toBe(false);
  });

  it("lets close win the border over red zone", () => {
    const h = getGameHighlight(
      game({ home_score: 10, away_score: 7, live: live(4, "8:00", true) })
    );
    expect(h).toMatchObject({ close: true, redZone: true });
    expect(highlightBorder(h)).toBe("close");
    expect(
      highlightBorder({ close: false, ending: false, redZone: true })
    ).toBe("redZone");
  });

  it("never highlights halftime", () => {
    const h = getGameHighlight(
      game({ status: GameStatus.Halftime, live: live(2, "0:00", true) })
    );
    expect(highlightBorder(h)).toBeNull();
  });
});

describe("pick state", () => {
  it("finds the user's side", () => {
    expect(userPickSide(game(), "1")).toBe("home");
    expect(userPickSide(game(), "2")).toBeNull();
    expect(userPickSide(game(), undefined)).toBeNull();
  });

  it("is covering/not covering live, won/lost once final", () => {
    const g = { home_score: 7, away_score: 0 };
    expect(getPickState(game(g), "home")).toBe("covering");
    expect(getPickState(game(g), "away")).toBe("notCovering");
    expect(getPickState(game({ ...g, status: GameStatus.Final }), "away")).toBe(
      "lost"
    );
    expect(getPickState(game({ status: GameStatus.Scheduled }), "home")).toBe(
      "notStarted"
    );
  });

  it("formats each side's line", () => {
    expect(sideLine(game(), "home")).toBe("−3.5");
    expect(sideLine(game(), "away")).toBe("+3.5");
    expect(sideLine(game({ cbs_spread: 0 }), "home")).toBe("PK");
  });
});

describe("hasBall", () => {
  const live = { possession: Possession.Away, possession_text: "TB 38" };

  it("marks the team the feed says has the ball", () => {
    expect(hasBall(game({ live }), "away")).toBe(true);
    expect(hasBall(game({ live }), "home")).toBe(false);
  });

  it("hides with no possession_text, since the spot may be stale", () => {
    expect(
      hasBall(game({ live: { ...live, possession_text: undefined } }), "away")
    ).toBe(false);
  });

  it("hides outside play (halftime, final)", () => {
    for (const status of [GameStatus.Halftime, GameStatus.Final]) {
      expect(hasBall(game({ status, live }), "away")).toBe(false);
    }
  });
});

describe("getBallSpot", () => {
  it("places yard_line (from the home goal) on an away-left field", () => {
    const spot = getBallSpot(
      game({
        live: {
          possession: Possession.Away,
          yard_line: 38,
          possession_text: "TB 38",
          down: 4,
          distance: 16,
        },
      })
    );
    // TB 38 is 38 yds from TB's (home) goal = 62% from the away end zone
    expect(spot).toEqual({
      ballPct: 62,
      firstDownPct: 78,
      label: "TB 38",
      driveStartPct: null,
      driveStartLabel: null,
    });
  });

  it("places drive_start on the same scale as the ball", () => {
    const spot = getBallSpot(
      game({
        home_team: { id: 10, abbr: "DEN" },
        away_team: { id: 20, abbr: "LAR" },
        live: {
          possession: Possession.Away,
          yard_line: 5,
          possession_text: "DEN 5",
          drive_start: { yard_line: 63, text: "LAR 37" },
        },
      })
    );
    // LAR (away, left) drove from its own 37 (37%) to the DEN 5 (95%)
    expect(spot).toMatchObject({
      ballPct: 95,
      driveStartPct: 37,
      driveStartLabel: "LAR 37",
    });
  });

  it("hides the ball when there's no current spot", () => {
    expect(
      getBallSpot(game({ live: { yard_line: 38, possession_text: undefined } }))
    ).toBeNull();
  });

  it("falls back to down_distance_text before the feed has yard_line", () => {
    const spot = getBallSpot(
      game({
        live: {
          possession: Possession.Away,
          down: 4,
          distance: 7,
          down_distance_text: "4th & 7 at MIN 37",
        },
      })
    );
    expect(spot).toMatchObject({
      ballPct: 37,
      firstDownPct: 44,
      label: "MIN 37",
      driveStartPct: null,
    });
  });
});

describe("groupGames", () => {
  it("orders live, upcoming, final -- each by kickoff", () => {
    const games = [
      game({ game_id: 1, status: GameStatus.Final, game_time: 1 }),
      game({ game_id: 2, status: GameStatus.Scheduled, game_time: 5 }),
      game({ game_id: 3, status: GameStatus.Halftime, game_time: 3 }),
      game({ game_id: 4, status: GameStatus.Inprogress, game_time: 2 }),
      game({ game_id: 5, status: GameStatus.Scheduled, game_time: 4 }),
    ];
    expect(
      groupGames(games).map(({ group, games }) => [
        group,
        games.map((g) => g.game_id),
      ])
    ).toEqual([
      ["Live", [4, 3]],
      ["Upcoming", [5, 2]],
      ["Final", [1]],
    ]);
  });
});

describe("yourPicks / pickTally", () => {
  const mine = (side: "home" | "away") =>
    side === "home"
      ? { home: [{ id: "7", name: "Me" }], away: [] }
      : { home: [], away: [{ id: "7", name: "Me" }] };

  it("lists only the user's games, in live, upcoming, final order", () => {
    const games = [
      game({ game_id: 1, status: GameStatus.Final, picks: mine("home") }),
      game({ game_id: 2, status: GameStatus.Scheduled, game_time: 5 }),
      game({ game_id: 3, status: GameStatus.Halftime, game_time: 3 }),
      game({
        game_id: 4,
        status: GameStatus.Inprogress,
        game_time: 2,
        picks: mine("away"),
      }),
      game({
        game_id: 5,
        status: GameStatus.Scheduled,
        game_time: 4,
        picks: mine("home"),
      }),
    ];
    expect(
      yourPicks(games, "7").map(({ game, side }) => [game.game_id, side])
    ).toEqual([
      [4, "away"],
      [5, "home"],
      [1, "home"],
    ]);
    expect(yourPicks(games, undefined)).toEqual([]);
  });

  it("counts each state in a fixed order and skips the empty ones", () => {
    // TB −3.5
    const picks = [
      // TB up 7–0: covering
      { game: game({ home_score: 7 }), side: "home" as const },
      // same game, MIN side: not covering
      { game: game({ home_score: 7 }), side: "away" as const },
      { game: game({ home_score: 7 }), side: "away" as const },
      // final, TB up 3: MIN won
      {
        game: game({ status: GameStatus.Final, home_score: 3 }),
        side: "away" as const,
      },
      { game: game({ status: GameStatus.Scheduled }), side: "home" as const },
    ];
    expect(pickTally(picks)).toBe(
      "1 won · 1 covering · 2 not covering · 1 to play"
    );
  });
});

describe("pickDeadline / picksRevealed", () => {
  // Week 4 of 2026 (EDT): TNF Thu Oct 1, 8:15 PM ET = 00:15 UTC Fri.
  const tnf = game({
    status: GameStatus.Scheduled,
    game_time: Date.parse("2026-10-02T00:15:00Z"),
  });
  const sunday = game({
    game_id: 2,
    status: GameStatus.Scheduled,
    game_time: Date.parse("2026-10-04T17:00:00Z"),
  });
  const deadline = Date.parse("2026-10-04T17:00:00Z"); // Sun 1 PM EDT

  it("is 1 PM ET on the Sunday after the first kickoff", () => {
    expect(pickDeadline([sunday, tnf])).toBe(deadline);
    // An unparseable kickoff (NaN) is skipped instead of throwing.
    expect(pickDeadline([sunday, { ...tnf, game_time: NaN }])).toBe(deadline);
    expect(pickDeadline([{ ...tnf, game_time: NaN }])).toBeNull();
  });

  it("uses the EST offset once daylight saving ends", () => {
    // Thu Nov 5, 2026 8:15 PM EST -> Sun Nov 8 1 PM EST = 18:00 UTC.
    const lateTnf = game({ game_time: Date.parse("2026-11-06T01:15:00Z") });
    expect(pickDeadline([lateTnf])).toBe(Date.parse("2026-11-08T18:00:00Z"));
  });

  it("stays on the same day when the first game is on Sunday", () => {
    expect(pickDeadline([sunday])).toBe(deadline);
  });

  it("is null for an empty week", () => {
    expect(pickDeadline([])).toBeNull();
  });

  it("hides an unstarted game's picks before the deadline", () => {
    const wed = Date.parse("2026-09-30T16:00:00Z");
    expect(picksRevealed(tnf, deadline, wed)).toBe(false);
    expect(picksRevealed(sunday, deadline, wed)).toBe(false);
  });

  it("reveals a game once it starts, even before the deadline", () => {
    const friday = Date.parse("2026-10-02T15:00:00Z");
    expect(
      picksRevealed({ ...tnf, status: GameStatus.Final }, deadline, friday)
    ).toBe(true);
    // Past kickoff but the feed hasn't flipped the status yet.
    expect(picksRevealed(tnf, deadline, friday)).toBe(true);
    expect(picksRevealed(sunday, deadline, friday)).toBe(false);
  });

  it("reveals every game after the deadline", () => {
    const late = game({
      game_id: 3,
      status: GameStatus.Scheduled,
      game_time: Date.parse("2026-10-06T00:15:00Z"), // MNF
    });
    expect(picksRevealed(late, deadline, deadline)).toBe(true);
  });
});

describe("teamLineText", () => {
  it("puts the spread by home and the total by away", () => {
    const g = game(); // TB (home) -3.5
    expect(teamLineText(g, "home", 44.5)).toBe("−3.5");
    expect(teamLineText(g, "away", 44.5)).toBe("O/U 44.5");
  });

  it("shows home's side as an underdog too, and PK", () => {
    expect(teamLineText(game({ cbs_spread: 2.5 }), "home")).toBe("+2.5");
    expect(teamLineText(game({ cbs_spread: 0 }), "home")).toBe("PK");
  });

  it("leaves away blank without a total", () => {
    expect(teamLineText(game(), "away")).toBe("");
    expect(teamLineText(game(), "away", null)).toBe("");
  });
});

describe("conversionLabel", () => {
  it("says nothing for a made extra point", () => {
    expect(
      conversionLabel({ type: "kick", good: true, text: "Chris Boswell Kick" })
    ).toBeNull();
  });

  it("says nothing while the try isn't on record", () => {
    expect(conversionLabel(null)).toBeNull();
    expect(conversionLabel(undefined)).toBeNull();
  });

  it("tells a missed extra point from a blocked one", () => {
    expect(
      conversionLabel({
        type: "kick",
        good: false,
        text: "Evan McPherson PAT Failed",
      })
    ).toBe("XP missed");
    expect(
      conversionLabel({
        type: "kick",
        good: false,
        text: "Drew Stevens PAT blocked",
      })
    ).toBe("XP blocked");
    expect(conversionLabel({ type: "kick", good: false, text: null })).toBe(
      "XP missed"
    );
  });

  it("always names a two-point try", () => {
    expect(
      conversionLabel({
        type: "two_point",
        good: true,
        text: "Caleb Williams Run for Two-Point Conversion",
      })
    ).toBe("2-pt good");
    expect(
      conversionLabel({
        type: "two_point",
        good: false,
        text: "Two-Point Pass Conversion Failed",
      })
    ).toBe("2-pt failed");
  });
});

describe("lastScoreNote", () => {
  const td = (
    team_id: number,
    conversion: ScoringPlay["conversion"]
  ): ScoringPlay => ({
    quarter: 1,
    clock: "9:04",
    team_id,
    type: "TD",
    description: "A 5 Yd Rush",
    conversion,
    player_name: null,
    home_score: 6,
    away_score: 0,
  });
  const missed = { type: "kick", good: false, text: "PAT Failed" } as const;
  const made = { type: "kick", good: true, text: "Kick" } as const;

  it("names the scoring team and the try", () => {
    expect(lastScoreNote(game({ scoring_plays: [td(10, missed)] }))).toEqual({
      abbr: "TB",
      text: "touchdown, XP missed",
    });
    expect(
      lastScoreNote(
        game({
          scoring_plays: [
            td(20, { type: "two_point", good: true, text: "Run" }),
          ],
        })
      )
    ).toEqual({ abbr: "MIN", text: "touchdown, 2-pt good" });
  });

  it("is quiet after a made kick, an unreported try, or no score", () => {
    expect(lastScoreNote(game({ scoring_plays: [td(10, made)] }))).toBeNull();
    expect(lastScoreNote(game({ scoring_plays: [td(10, null)] }))).toBeNull();
    expect(lastScoreNote(game({ scoring_plays: [] }))).toBeNull();
    expect(lastScoreNote(game())).toBeNull();
  });

  it("goes away at the next score", () => {
    expect(
      lastScoreNote(game({ scoring_plays: [td(10, missed), td(20, made)] }))
    ).toBeNull();
  });
});
