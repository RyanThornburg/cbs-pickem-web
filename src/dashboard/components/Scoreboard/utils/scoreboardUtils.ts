import {
  Game,
  GameStatus,
  Possession,
  ScoringConversion,
} from "../../../types";

// When a live game gets a highlighted border -- frontend display config, same
// reasoning as GamesCard's WEATHER_THRESHOLDS (a judgment call likely to be
// retuned, so it lives here rather than in the data pipeline).
export const CLOSE_GAME = {
  // "Close" only counts from this quarter on -- a 3-point cover margin in
  // the 1st quarter isn't worth flagging.
  minQuarter: 3,
  // Cover flips on a swing of this many points or fewer (one score).
  maxSwingPts: 7,
  // "Close and ending": under this much time left in the 4th, or any OT.
  endingSeconds: 5 * 60,
};

export type Side = "home" | "away";

export const isLiveStatus = (status: GameStatus): boolean =>
  status === GameStatus.Inprogress ||
  status === GameStatus.Halftime ||
  status === GameStatus.Delayed;

export const hasStarted = (game: Game): boolean =>
  game.status !== GameStatus.Scheduled;

// Picks lock at 1 PM ET on the week's Sunday. Before that, a game's picks
// only show once it kicks off (Thursday, and later Friday/Saturday games),
// so an empty pick list on an unstarted game means "not revealed yet", not
// "nobody picked it".
export const PICK_DEADLINE_ET_HOUR = 13;

const ET_PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  weekday: "short",
  hourCycle: "h23",
});

const etParts = (ms: number) => {
  const parts = Object.fromEntries(
    ET_PARTS.formatToParts(new Date(ms)).map((p) => [p.type, p.value])
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    weekday: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
      parts.weekday
    ),
  };
};

// 1 PM ET on the first Sunday on or after the week's earliest kickoff, as
// epoch ms. Null for an empty week. A kickoff the feed sent as something
// unparseable (NaN) is skipped: Intl throws on it, which took the whole page
// down, since Scoreboard stays mounted behind the other tabs.
export const pickDeadline = (games: Game[]): number | null => {
  const times = games.map((g) => g.game_time).filter(Number.isFinite);
  if (!times.length) return null;
  const first = etParts(Math.min(...times));
  const daysToSunday = (7 - first.weekday) % 7;
  // Guess EST (UTC-5), then pull back an hour if that lands at 2 PM (EDT).
  const guess = Date.UTC(
    first.year,
    first.month - 1,
    first.day + daysToSunday,
    PICK_DEADLINE_ET_HOUR + 5
  );
  return etParts(guess).hour === PICK_DEADLINE_ET_HOUR
    ? guess
    : guess - 60 * 60 * 1000;
};

// Whether "Nobody picked this game" is true yet: picks have locked, or this
// game has started (or reached kickoff while the feed still says scheduled).
export const picksRevealed = (
  game: Game,
  deadline: number | null,
  now: number
): boolean =>
  hasStarted(game) ||
  now >= game.game_time ||
  deadline === null ||
  now >= deadline;

export interface CoverState {
  // home_score + cbs_spread - away_score: > 0 home covering, < 0 away
  margin: number;
  side: Side | null; // null on a push
  by: number;
}

// cbs_spread is the home team's line (negative = home favored), the line the
// pool is graded against. Same formula as weekGames' getGameCoverResult.
export const getCover = (game: Game): CoverState | null => {
  if (!hasStarted(game) || game.cbs_spread == null) return null;
  const margin = game.home_score + game.cbs_spread - game.away_score;
  return {
    margin,
    side: margin > 0 ? "home" : margin < 0 ? "away" : null,
    by: Math.abs(margin),
  };
};

// Points the trailing side needs to take the cover: half-point lines flip on
// the next whole point; whole-number lines push first, so it takes one more.
export const swingToFlip = (by: number): number =>
  Number.isInteger(by) ? by + 1 : Math.ceil(by);

const clockSeconds = (clock?: string): number => {
  const [min, sec] = (clock ?? "").split(":").map(Number);
  return (min || 0) * 60 + (sec || 0);
};

export interface GameHighlight {
  close: boolean;
  ending: boolean;
  redZone: boolean;
}

// Only IN_PROGRESS games get highlighted -- halftime/delayed have no clock
// running and no ball spot worth flagging.
export const getGameHighlight = (game: Game): GameHighlight => {
  const none = { close: false, ending: false, redZone: false };
  if (game.status !== GameStatus.Inprogress || !game.live) return none;

  const { quarter = 0, time_remaining, is_red_zone } = game.live;
  const cover = getCover(game);
  const close =
    !!cover &&
    quarter >= CLOSE_GAME.minQuarter &&
    (cover.side === null || swingToFlip(cover.by) <= CLOSE_GAME.maxSwingPts);
  const ending =
    close &&
    (quarter > 4 ||
      (quarter === 4 &&
        clockSeconds(time_remaining) <= CLOSE_GAME.endingSeconds));

  return { close, ending, redZone: !!is_red_zone };
};

// One border per game: close (or close-and-ending) wins over red zone -- the
// red zone still shows as its own badge.
export type HighlightBorder = "ending" | "close" | "redZone" | null;

export const highlightBorder = (h: GameHighlight): HighlightBorder =>
  h.ending ? "ending" : h.close ? "close" : h.redZone ? "redZone" : null;

export type PickState =
  "notStarted" | "covering" | "notCovering" | "push" | "won" | "lost";

// Which side of this game a user picked, if any.
export const userPickSide = (game: Game, userId?: string): Side | null => {
  if (!userId) return null;
  if (game.picks.home.some((u) => u.id === userId)) return "home";
  if (game.picks.away.some((u) => u.id === userId)) return "away";
  return null;
};

export const getPickState = (game: Game, side: Side): PickState => {
  const cover = getCover(game);
  if (!cover) return "notStarted";
  if (cover.side === null) return "push";
  const ok = cover.side === side;
  if (game.status === GameStatus.Final) return ok ? "won" : "lost";
  return ok ? "covering" : "notCovering";
};

// A cover margin as people say it: 0.5 → "½", 3.5 → "3½", 7 → "7".
export const formatPts = (pts: number): string => {
  const whole = Math.floor(pts);
  const half = pts - whole >= 0.5;
  return half ? `${whole || ""}½` : `${whole}`;
};

// The pick's state with its margin, in plain words: "Covering by ½",
// "Needs 4 to cover", "Won by 3½". `short` is for the compact rows.
export const pickStateText = (
  game: Game,
  side: Side
): { full: string; short: string } => {
  const state = getPickState(game, side);
  const by = getCover(game)?.by ?? 0;
  switch (state) {
    case "covering":
      return {
        full: `Covering by ${formatPts(by)}`,
        short: `by ${formatPts(by)}`,
      };
    case "notCovering":
      return {
        full: `Needs ${swingToFlip(by)} to cover`,
        short: `needs ${swingToFlip(by)}`,
      };
    case "won":
      return { full: `Won by ${formatPts(by)}`, short: "won" };
    case "lost":
      return { full: `Lost by ${formatPts(by)}`, short: "lost" };
    case "push":
      return { full: "Push", short: "push" };
    default:
      return { full: "Not started", short: "" };
  }
};

// The spread from one side's point of view: "+2.5", "−3", "PK".
export const sideLine = (game: Game, side: Side): string => {
  if (game.cbs_spread == null) return "";
  const value = side === "home" ? game.cbs_spread : -game.cbs_spread;
  if (value === 0) return "PK";
  return `${value < 0 ? "−" : "+"}${Math.abs(value)}`;
};

// The line shown under each team: the spread next to home (from home's side;
// away's is just the inverse), the game total next to away.
export const teamLineText = (
  game: Game,
  side: Side,
  total?: number | null
): string =>
  side === "home"
    ? sideLine(game, "home")
    : total != null
      ? `O/U ${total}`
      : "";

// No possession_text means the feed's spot may be stale (the field strip
// hides its ball then too), so the name-line mark hides with it.
export const hasBall = (game: Game, side: Side): boolean =>
  game.status === GameStatus.Inprogress &&
  !!game.live?.possession_text &&
  game.live?.possession ===
    (side === "home" ? Possession.Home : Possession.Away);

export interface BallSpot {
  // Percent across a field drawn with the AWAY end zone on the left (the away
  // team is listed first everywhere on the scoreboard).
  ballPct: number;
  firstDownPct: number | null;
  label: string;
  // Where the current drive began, same scale as ballPct -- only from the
  // feed's drive_start, never derived from drive_text's net yards (penalties
  // would put it in the wrong place).
  driveStartPct: number | null;
  driveStartLabel: string | null;
}

// From the home goal line (yard_line) when the feed has it; before the
// pipeline deploy, falls back to parsing "4th & 7 at MIN 37".
export const getBallSpot = (game: Game): BallSpot | null => {
  const live = game.live;
  if (game.status !== GameStatus.Inprogress || !live) return null;

  let yardsFromHomeGoal: number | null = null;
  let label = "";
  let driveStartPct: number | null = null;
  let driveStartLabel: string | null = null;
  if (live.yard_line != null && live.possession_text) {
    yardsFromHomeGoal = live.yard_line;
    label = live.possession_text;
    if (live.drive_start?.yard_line != null) {
      driveStartPct = 100 - live.drive_start.yard_line;
      driveStartLabel = live.drive_start.text;
    }
  } else {
    const match = /at (\w+) (\d+)/.exec(live.down_distance_text ?? "");
    if (match) {
      const [, team, yards] = match;
      yardsFromHomeGoal =
        team === game.home_team.abbr ? Number(yards) : 100 - Number(yards);
      label = `${team} ${yards}`;
    }
  }
  if (yardsFromHomeGoal == null) return null;

  const ballPct = 100 - yardsFromHomeGoal;
  // Home drives toward the away goal (left, lower pct); away drives right.
  const direction = live.possession === Possession.Home ? -1 : 1;
  const firstDownPct =
    live.down && live.down > 0 && live.distance
      ? Math.min(100, Math.max(0, ballPct + direction * live.distance))
      : null;

  return { ballPct, firstDownPct, label, driveStartPct, driveStartLabel };
};

// "Q3 11:07", "OT 4:12", "Halftime", "Final", "Final/OT".
export const statusLabel = (game: Game): string => {
  switch (game.status) {
    case GameStatus.Final:
      return game.linescore?.home.ot != null ? "Final/OT" : "Final";
    case GameStatus.Halftime:
      return "Halftime";
    case GameStatus.Delayed:
      return "Delayed";
    case GameStatus.Inprogress: {
      const quarter = game.live?.quarter ?? 0;
      const period = quarter > 4 ? "OT" : `Q${quarter}`;
      return `${period} ${game.live?.time_remaining ?? ""}`.trim();
    }
    default:
      return "";
  }
};

export type ScoreboardGroup = "Live" | "Upcoming" | "Final";

const STATUS_ORDER = (game: Game): number =>
  isLiveStatus(game.status) ? 0 : game.status === GameStatus.Scheduled ? 1 : 2;

const byStatusThenKickoff = (a: Game, b: Game) =>
  STATUS_ORDER(a) - STATUS_ORDER(b) ||
  a.game_time - b.game_time ||
  a.game_id - b.game_id;

// Fixed order, never re-sorted by how close a game is: people learn where to
// look. Live, then upcoming, then final -- each by kickoff time.
export const groupGames = (
  games: Game[]
): { group: ScoreboardGroup; games: Game[] }[] => {
  const groups: { group: ScoreboardGroup; games: Game[] }[] = [
    { group: "Live", games: games.filter((g) => isLiveStatus(g.status)) },
    {
      group: "Upcoming",
      games: games.filter((g) => g.status === GameStatus.Scheduled),
    },
    {
      group: "Final",
      games: games.filter((g) => g.status === GameStatus.Final),
    },
  ];
  return groups
    .map(({ group, games }) => ({
      group,
      games: [...games].sort(byStatusThenKickoff),
    }))
    .filter(({ games }) => games.length > 0);
};

// The selected user's games for the "Your picks" strip, in the list's own
// order (live, upcoming, final). Only picks that are public show up: before
// a game's picks are revealed its pick lists are empty.
export const yourPicks = (
  games: Game[],
  userId?: string
): { game: Game; side: Side }[] =>
  games
    .map((game) => ({ game, side: userPickSide(game, userId) }))
    .filter((p): p is { game: Game; side: Side } => p.side !== null)
    .sort((a, b) => byStatusThenKickoff(a.game, b.game));

// One line for the strip's heading: "1 won · 1 covering · 3 not covering".
const TALLY_ORDER: [PickState, string][] = [
  ["won", "won"],
  ["covering", "covering"],
  ["push", "push"],
  ["notCovering", "not covering"],
  ["lost", "lost"],
  ["notStarted", "to play"],
];
export const pickTally = (picks: { game: Game; side: Side }[]): string => {
  const counts = new Map<PickState, number>();
  for (const { game, side } of picks) {
    const state = getPickState(game, side);
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  return TALLY_ORDER.filter(([state]) => counts.has(state))
    .map(([state, word]) => `${counts.get(state)} ${word}`)
    .join(" · ");
};

// The try after a touchdown, as a short tag on its scoring play. A made
// extra point is the usual case and gets no tag; so does a try that isn't
// on record yet (or never happened), which the feed sends as null.
export const conversionLabel = (
  conversion: ScoringConversion | null | undefined
): string | null => {
  if (!conversion) return null;
  if (conversion.type === "two_point") {
    return conversion.good ? "2-pt good" : "2-pt failed";
  }
  if (conversion.type !== "kick" || conversion.good) return null;
  return /block/i.test(conversion.text ?? "") ? "XP blocked" : "XP missed";
};

// For the live card: the latest score, but only when it was a touchdown
// whose try was anything but a made kick -- the one time the score alone
// (6-0, 8-0) leaves a question. Gone again at the next score.
export const lastScoreNote = (
  game: Game
): { abbr: string; text: string } | null => {
  const play = game.scoring_plays?.at(-1);
  const label = conversionLabel(play?.conversion);
  if (!play || !label) return null;
  const team =
    play.team_id === game.home_team.id ? game.home_team : game.away_team;
  return { abbr: team.abbr, text: `touchdown, ${label}` };
};
