export interface UserId {
  id: string;
  name: string;
}

export interface UserPick {
  game_id: number;
  team: string;
  is_correct: boolean | null;
  trending_status?: string;
  game_status: GameStatus;
  visible: boolean;
  // The picked team's CBS line (-3.5 = gave 3.5), when the game has one.
  line?: number;
}

// One prize period from meta:current / the leaderboard's `periods` list
// (reference: https://claude.ai/artifact/AZkRwzPfoj4ntTSzzasjYW). The list
// is in display order and always starts with `overall`; the rest can be
// halves, thirds or anything else, so nothing should name them by key.
export interface PayPeriod {
  key: string;
  label: string; // "Second Half"
  start_week: number;
  // Already resolved to the season's last week; null only before the
  // season's weeks have loaded on the data side.
  end_week: number | null;
  paid_places: number;
  pay_last_place: boolean;
  // Dollars per paid place, 1st first. Only Admin › Payouts reads it (prize
  // amounts stay off public pages); missing on older keys.
  payouts?: number[] | null;
  // Leaderboard key only (not meta:current): true once every week of the
  // period is final and CBS has graded every pick, so its places and
  // payouts won't change. Stays true on later weeks' keys. Missing on keys
  // written before the data side added it (2026-11-12): unknown, not false.
  final?: boolean;
}

// One player's standing in one period. `score` is graded points only
// (null before the period starts); `place` is re-ranked client-side on the
// displayed score, see GetUserByWeek. The last place fields aren't shown
// yet: no 2026 period pays last place.
export interface UserPeriodStanding {
  score: number | null;
  place: number | null;
  in_money: boolean;
  last_place_eligible: boolean | null;
  in_money_last_place: boolean;
}

export interface RankedUser {
  id: string;
  name: string;
  weekly_score: number;
  trending_score: number;
  cumulative_score: number;
  place: number;
  // Keyed by PayPeriod.key; every period has an entry, overall included.
  periods: Record<string, UserPeriodStanding>;
  picks: UserPick[];
  // From the leaderboard feed; can be missing early in a week, which means
  // unknown, not "hasn't submitted".
  has_submitted_picks?: boolean;
}

export enum GameStatus {
  Final = "FINAL",
  Inprogress = "IN_PROGRESS",
  Scheduled = "SCHEDULED",
  Halftime = "HALFTIME",
  Delayed = "DELAYED",
}

export interface GameLive {
  quarter?: number;
  time_remaining?: string;
  possession?: Possession;
  // Numeric down/distance -- down is -1 on a try/kickoff (distance 0, no text)
  down?: number;
  distance?: number;
  down_distance_text?: string;
  is_red_zone?: boolean;
  home_timeouts?: number;
  away_timeouts?: number;
  // Yards from the HOME team's goal line (0-100), regardless of possession.
  // May hold a stale spot between possessions -- only trust it while
  // possession_text is set.
  yard_line?: number;
  possession_text?: string; // the spot as printed, "TB 38"
  last_play?: { text: string | null; type: string | null };
  drive_text?: string; // "10 plays, 17 yards, 5:10"
  // Where the current drive began, same home-goal-line frame as yard_line.
  // Both null when ESPN has no drive; can briefly still be the previous
  // drive's right after a change of possession, until the first snap.
  drive_start?: { yard_line: number | null; text: string | null };
  win_probability?: { home: number | null; away: number | null };
  // Actual conditions right now, same shape as the kickoff forecast; null
  // for domes/retractables.
  weather?: Forecast | null;
}

// Scoreboard feed fields. All optional: weeks that were already complete when
// they shipped (weeks 1-2 of 2026) never get them.
export interface LinescoreSide {
  q1: number | null;
  q2: number | null;
  q3: number | null;
  q4: number | null;
  ot: number | null;
}

export interface Linescore {
  home: LinescoreSide;
  away: LinescoreSide;
}

// One player's line -- `stats` keys vary by group (passing/rushing/...) and
// the source can add keys without notice, so it's an open record.
// Compound values stay strings: comp_att "38/52", sacks "2-8".
export interface PlayerLine {
  name: string;
  sports_io_player_id?: number;
  image?: string | null;
  stats: Record<string, number | string | null>;
}

export interface TeamLeaders {
  passing: PlayerLine | null;
  rushing: PlayerLine | null;
  receiving: PlayerLine | null;
}

export interface GameLeaders {
  home: TeamLeaders;
  away: TeamLeaders;
}

// A touchdown's extra point or two-point try. On the play it is null until
// ESPN reports the try (a minute or two), and for good when there was none
// (an overtime winner, a touchdown as time expired): null never means
// "missed", that is `good: false`. Missing on keys from before 2026-11-29.
export interface ScoringConversion {
  type: "kick" | "two_point";
  good: boolean;
  text: string | null; // ESPN's wording, "Evan McPherson PAT Failed"
}

// Chronological -- sort by array position, never by clock (null on ~15%).
export interface ScoringPlay {
  quarter: number; // 5 = OT
  clock: string | null;
  team_id: number;
  type: string; // TD, FG, SF/Safety, 2PTC -- plus rare odd values
  description: string;
  conversion?: ScoringConversion | null;
  player_name: string | null;
  home_score: number; // score after this play
  away_score: number;
}

// `game:{season}:{game_id}:details` -- fetched only when a game is opened.
export interface TeamBoxScore {
  first_downs_total?: number;
  third_down_conversions?: number;
  third_down_attempts?: number;
  fourth_down_conversions?: number;
  fourth_down_attempts?: number;
  redzone_made?: number;
  redzone_attempts?: number;
  plays_total?: number;
  yards_total?: number;
  yards_per_play?: number;
  passing_yards?: number;
  rushing_yards?: number;
  penalties?: number;
  penalty_yards?: number;
  // this team's giveaways
  total_turnovers?: number;
  sacks_given_up?: number;
  time_of_possession_sec?: number;
  punts?: number;
  punt_yards?: number;
  punt_average?: number; // one decimal
  [key: string]: number | undefined;
}

export interface GameDetails {
  game_id: number;
  updated_at: string;
  box_score: { home: TeamBoxScore; away: TeamBoxScore } | null;
  players: {
    home: Record<string, PlayerLine[]>;
    away: Record<string, PlayerLine[]>;
  } | null;
  // Chronological. Filled from 15-second snapshots while the game is live
  // ("live"), then replaced by ESPN's per-play curve shortly after it ends
  // ("final"). The two don't line up point for point.
  win_probability: WinProbabilityPoint[] | null;
  // Missing on keys written before the live curve shipped.
  win_probability_source?: "live" | "final" | null;
}

export interface WinProbabilityPoint {
  // 1-4, 5 = OT; 0 = ESPN's pre-kickoff point (final curve only).
  period: number;
  // Time left in the period, "8:28"; null on the pre-kickoff point.
  clock: string | null;
  home_win_pct: number; // 0-100
  home_score: number;
  away_score: number;
  // Live curve: the score changed since the previous point.
  scoring_play: boolean;
}

export interface Game {
  game_id: number;
  home_team: Team;
  away_team: Team;
  status: GameStatus;
  home_score: number;
  away_score: number;
  game_time: number;
  cbs_spread?: number;
  tv_network?: string;
  gametracker_url?: string;
  stadium?: Stadium;
  neutral_site?: boolean;
  forecast?: Forecast | null;
  picks: {
    home: UserId[];
    away: UserId[];
  };
  live?: GameLive;
  status_desc?: string;
  linescore?: Linescore | null;
  leaders?: GameLeaders | null;
  scoring_plays?: ScoringPlay[];
}

export interface TeamRecord {
  wins: number;
  losses: number;
  ties: number;
}

export interface Team {
  id: number;
  abbr: string;
  name?: string; // "Steelers"
  record?: TeamRecord;
}

export interface Stadium {
  name: string;
  city: string;
  state?: string;
  country: string;
  latitude?: number;
  longitude?: number;
  roof_type: "Open" | "Dome" | "Retractable";
  surface_type?: string;
}

export interface Forecast {
  temp_f: number;
  feels_like_f: number;
  condition: string;
  icon?: string;
  precip_type: string;
  wind_speed_mph: number;
  wind_gust_mph: number;
  wind_direction?: string;
  precipitation_pct: number;
  visibility_mi: number;
  // Official alerts for the venue. Only `title` is populated so far.
  weather_alerts?: WeatherAlert[];
  // Present on every forecast, but only populated once the game is inside
  // the hourly-forecast window -- until then every field is null and
  // `hours` is []. Treat an empty `hours` as "no during-game data", not zeros.
  during_game?: DuringGameForecast | null;
  source?: string | null;
  captured_at?: string;
}

// Only `title` is populated so far -- the rest have been null on every
// alert seen live.
export interface WeatherAlert {
  title: string;
  severity: string | null;
  starts: string | null;
  expires: string | null;
  uri: string | null;
}

export interface DuringGameForecast {
  precipitation_pct_max: number | null;
  // Defaults to "rain" even when every hour is 0% -- read precip off the
  // pct/condition, not this.
  precip_type: string | null;
  wind_gust_mph_max: number | null;
  temp_f_low: number | null;
  temp_f_high: number | null;
  snow_accumulation_in: number | null;
  hours: HourlyForecast[];
}

export interface HourlyForecast {
  time: string;
  temp_f: number;
  feels_like_f: number;
  condition: string;
  icon?: string | null;
  precip_type: string | null;
  precipitation_pct: number;
  wind_speed_mph: number;
  wind_gust_mph: number;
  wind_direction?: string;
}

export interface MarketSpread {
  book_count: number;
  open: number;
  open_agreement: number;
  close: number;
  close_agreement: number;
}

// One side of a book's line: for spread/moneyline home/away means the team.
// For total there's no team side -- odds_snapshots just reuses the same
// home/away columns, confirmed: home_point/home_price is the Over line and
// price, away_point/away_price is the Under.
export interface BookMarketSide {
  home_point: number | null;
  home_price: number | null;
  away_point: number | null;
  away_price: number | null;
  captured_at: string;
}

export interface Book {
  bookmaker: string;
  moneyline?: BookMarketSide;
  spread?: BookMarketSide;
  total?: BookMarketSide;
}

export enum Possession {
  Away = "AWAY",
  Home = "HOME",
}

export interface TeamPickCount {
  id: number;
  abbr: string;
  name: string;
  game_id: number;
  pick_count: number;
  opponent_pick_count: number;
  pct_of_game_pickers: number;
}

export interface ColdTeam {
  id: number;
  abbr: string;
  name: string;
  game_id: number;
}

export interface OneSidedGame {
  game_id: number;
  home_team: Team;
  away_team: Team;
  home_picks: number;
  away_picks: number;
  consensus_side: "home" | "away";
  consensus_pct: number;
}

export interface AllAlonePick {
  game_id: number;
  user_id: number;
  name: string;
  picked_team_id: number;
  abbr: string;
  opposing_count: number;
}

export interface LineMover {
  game_id: number;
  home_team: Team;
  away_team: Team;
  open: number;
  close: number;
  movement: number;
  book_count: number;
}

export interface WeekTrends {
  week: number;
  updated_at: string;
  pick_popularity: TeamPickCount[];
  cold_teams: ColdTeam[];
  one_sided_games: OneSidedGame[];
  all_alone_picks: AllAlonePick[];
  spread_movers: LineMover[];
}

export interface TeamPickTotal {
  id: number;
  abbr: string;
  name: string;
  total_picks: number;
  pct_of_all_picks: number;
}

export interface ColdTeamSeason {
  id: number;
  abbr: string;
  name: string;
}

export interface TeamAtsRecord {
  id: number;
  abbr: string;
  name: string;
  covers: number;
  pushes: number;
  losses: number;
  cover_pct: number;
}

export interface SeasonAllAlonePick extends AllAlonePick {
  week_number: number;
}

// Pool-wide version of a user's personal TrapTeam (types.ts) -- same
// trap_score = pct_of_all_picks * (1 - cover_pct) formula, unscoped to one
// user.
export interface GroupTrapTeam {
  id: number;
  abbr: string;
  name: string;
  total_picks: number;
  pct_of_all_picks: number;
  cover_pct: number;
  trap_score: number;
}

// Per team, everyone who picked it ("believers") vs everyone who picked
// their opponent instead ("faders"), each with their own ATS accuracy on
// that split. Team-centric ("who's actually right when people disagree"),
// not a user-vs-user pairing.
export interface TeamBelieversFaders {
  id: number;
  abbr: string;
  name: string;
  believers: { pick_count: number; accuracy: number };
  faders: { pick_count: number; accuracy: number };
}

export interface SeasonTrends {
  season: number;
  updated_at: string;
  team_pick_totals: TeamPickTotal[];
  cold_teams_season: ColdTeamSeason[];
  team_ats_record: TeamAtsRecord[];
  trap_team: GroupTrapTeam[];
  team_believers_faders: TeamBelieversFaders[];
  all_alone_picks_season: SeasonAllAlonePick[];
}

export interface TeamRef {
  id: number;
  abbr: string;
  name: string;
}

export interface SeasonHistoryEntry {
  season: number;
  incomplete: boolean;
  rank: number;
  score: number;
  // Won the overall last place prize.
  last_place?: boolean;
  periods?: HistoricalPeriodResults;
}

export interface CareerTrend {
  last_season: { season: number; rank: number; score: number } | null;
  prior_season: { season: number; rank: number; score: number } | null;
  rank_change: number | null;
  // "improving" = rank went down (better) from prior_season to last_season,
  // "declining" = rank went up (worse), "same" = tied. Both season fields
  // are past, closed seasons -- this says nothing about current_rank.
  direction: "improving" | "declining" | "same" | string;
}

export interface UserCareer {
  years_played: number;
  titles: number;
  best_finish: number;
  best_finish_years: number[];
  season_history: SeasonHistoryEntry[];
  trend: CareerTrend | null;
}

// One side of a pick-bias split (home/away/favorite/underdog): how often the
// user picks that side, season-wide. A plain proportion with no ordering:
// CBS exposes no per-pick timestamp, so there's no real pick-by-pick streak.
export interface PickBiasSide {
  pct: number;
  picks: number;
}

export interface PickBias {
  home: PickBiasSide;
  away: PickBiasSide;
  favorite: PickBiasSide;
  underdog: PickBiasSide;
}

export interface HotStreak {
  threshold_pct: number;
  current_streak: number;
  longest_streak: number;
}

export interface TeamPickStreak {
  current: { team: TeamRef; weeks: number } | null;
  longest: { team: TeamRef; weeks: number } | null;
  most_picked_team: { team: TeamRef; count: number } | null;
}

export interface ContrarianStats {
  contrarian_picks: number;
  contrarian_accuracy_pct: number | null;
  chalk_picks: number;
  chalk_accuracy_pct: number | null;
}

// current_season's matchup/records fields form a 2x2:
//   picks FOR this team only   x   either side of the matchup
//   bad:  trap_team                blind_spot_team
//   good: lucky_team               sweet_spot_team
// The "picks for" pair is volume-weighted, so a team picked ten times and
// lost eight outranks one picked twice and lost twice.

// Shared shape for trap_team/lucky_team -- "picks for this team only",
// weighted by pct_of_picks so a habit that's actually costly/rewarding
// outranks a small-sample blip. See SpotTeam for the either-side-of-the-
// matchup counterpart (blind_spot_team/sweet_spot_team).
export interface VolumeWeightedTeam {
  team: TeamRef;
  wins: number;
  losses: number;
  win_pct: number;
  pct_of_picks: number;
}

// "The team you keep picking that keeps burning you" --
// trap_score = pct_of_picks * (1 - win_pct). Guarded: null unless
// win_pct < 0.5 (an exact .500 team reports null for both trap_team and
// lucky_team). Has a
// pool-wide counterpart on season:{season}:trends (same shape, unscoped to
// one user).
export interface TrapTeam extends VolumeWeightedTeam {
  trap_score: number;
}

// The volume-weighted flip side of trap_team --
// lucky_score = pct_of_picks * win_pct. Guarded: null unless win_pct > 0.5.
export interface LuckyTeam extends VolumeWeightedTeam {
  lucky_score: number;
}

// Combined accuracy on a team's games regardless of which side was picked --
// picking team P and fading P's opponent are the same real bet (P covers
// exactly when O doesn't), so every graded pick counts toward both teams'
// tallies at once. Different question from trap_team/lucky_team ("stop
// picking FOR this team") -- this is "stop picking this team's games AT ALL,
// either way." blind_spot_team requires accuracy < 0.5, sweet_spot_team
// requires accuracy > 0.5.
export interface SpotTeam {
  team: TeamRef;
  picks: number;
  accuracy: number;
}

export interface WeekScore {
  week_number: number;
  score: number;
}

export interface ClutchStats {
  money_week_accuracy_pct: number | null;
  season_accuracy_pct: number | null;
  money_weeks_counted: number;
}

// Population stddev of weekly scores; null until 2+ complete weeks exist.
// Lower means steadier week to week.
export interface ConsistencyStats {
  stddev: number;
  weeks_counted: number;
}

export interface UserSeasonCurrent {
  total_picks: number;
  total_correct: number;
  accuracy_pct: number;
  current_rank: number;
  hot_streak: HotStreak;
  team_pick_streak: TeamPickStreak;
  pick_bias: PickBias;
  contrarian: ContrarianStats;
  trap_team: TrapTeam | null;
  lucky_team: LuckyTeam | null;
  blind_spot_team: SpotTeam | null;
  sweet_spot_team: SpotTeam | null;
  best_week: WeekScore | null;
  worst_week: WeekScore | null;
  consistency: ConsistencyStats | null;
  clutch: ClutchStats;
  // Added 2026-09-30; null for a user with no picks yet. Optional so an
  // older profile without it still parses.
  records?: UserPickRecords | null;
}

// A plain win-loss record, shared by user profiles and team keys. `picks`
// counts every pick; wins/losses only graded ones (the gap is games not
// graded yet). CBS lines carry a half point, so there are no pushes.
// win_pct is a 0-1 fraction, null when nothing is graded.
export interface PickRecord {
  picks: number;
  wins: number;
  losses: number;
  win_pct: number | null;
}

export interface SideRoleRecord extends PickRecord {
  side: "home" | "away";
  role: "favorite" | "underdog";
}

export type SpreadBucket =
  | "big_favorite"
  | "mid_favorite"
  | "small_favorite"
  | "pickem"
  | "small_underdog"
  | "mid_underdog"
  | "big_underdog";

export interface SpreadBucketRecord extends PickRecord {
  bucket: SpreadBucket;
}

export interface UserTeamRecord {
  team: TeamRef;
  // Picking this team / picking their opponent.
  picked: PickRecord;
  against: PickRecord;
}

// current_season.records on user:{id}:season:{season}. side_roles (always 4,
// home fav, home dog, away fav, away dog) and spread_buckets (always 7, big
// favorite to big underdog) were added 2026-10-02, so read both as optional.
// A team the user never picked or faced is missing from `teams`.
export interface UserPickRecords {
  home: PickRecord;
  away: PickRecord;
  favorite: PickRecord;
  underdog: PickRecord;
  side_roles?: SideRoleRecord[];
  spread_buckets?: SpreadBucketRecord[];
  teams: UserTeamRecord[];
}

// season:{season}:standings and team:{season}:{id}. Team ids are the same
// internal ids the games key uses.
export interface WinLoss {
  wins: number;
  losses: number;
  ties: number;
}

// Record against the CBS line the pool picks with.
export interface AtsSplit {
  covers: number;
  losses: number;
  cover_pct: number | null;
}

export interface StandingsTeam extends WinLoss {
  // 1-4 within the division; the array is already in this order.
  rank: number;
  team: TeamRef;
  // ESPN's conference rank (1-16). Division winners 1-4, wild card 5-7,
  // out 8-16. Full NFL tiebreakers applied. null until ESPN data loads.
  seed: number | null;
  // Games behind the #1 seed in the team's conference. 0.0 for the leader.
  // null until ESPN data loads.
  games_behind: number | null;
  // A tie counts as half a win; null before a team's first game.
  win_pct: number | null;
  points_for: number;
  points_against: number;
  point_diff: number;
  home: WinLoss;
  road: WinLoss;
  division_record: WinLoss;
  conference_record: WinLoss;
  // "W3", "L1", "T1"; null before the first game.
  streak: string | null;
  ats: AtsSplit;
  // The pool's record picking this team / their opponents, the same numbers
  // as the team key's pool. Added 2026-10-02, so optional until every
  // standings key in KV has been rewritten with it.
  pool?: { picked: PickRecord; against: PickRecord };
}

export interface StandingsDivision {
  // Includes the conference: "AFC East".
  name: string;
  teams: StandingsTeam[];
}

export interface StandingsConference {
  name: string;
  abbr: string;
  divisions: StandingsDivision[];
}

// AFC then NFC, each East/North/South/West.
export interface NflStandings {
  season: number;
  updated_at: string;
  conferences: StandingsConference[];
}

export interface PoolPicker extends PickRecord {
  user_id: number;
  name: string;
}

export interface TeamGame {
  game_id: number;
  week_number: number;
  game_time: string;
  side: "home" | "away";
  opponent: TeamRef;
  // This team's own CBS line (-7.5 = gave 7.5); null until CBS sets it.
  line: number | null;
  status: string;
  // Final only: null until the game is final, even while it's live.
  score: number | null;
  opponent_score: number | null;
  result: "W" | "L" | "T" | null;
  covered: boolean | null;
  // How many in the pool took this team / the opponent. Grows during the
  // week as picks reveal.
  pool_picked: number;
  pool_against: number;
}

export interface TeamProfile {
  season: number;
  updated_at: string;
  team: TeamRef & { conference: string; division: string };
  record: WinLoss;
  ats: {
    overall: AtsSplit;
    home: AtsSplit;
    away: AtsSplit;
    favorite: AtsSplit;
    underdog: AtsSplit;
  };
  pool: {
    picked: PickRecord;
    against: PickRecord;
    // Most picks first.
    believers: PoolPicker[];
    faders: PoolPicker[];
  };
  // The whole regular season in kickoff order, played and unplayed.
  games: TeamGame[];
}

export interface UserSeasonTrends {
  user_id: number;
  name: string;
  season: number;
  career: UserCareer;
  current_season: UserSeasonCurrent;
  updated_at: string;
}

// meta:admin -- pipeline health summary, rewritten by the data repo on every
// orchestration tick (~once a minute), served only to the admin via
// /api/admin/status. Every timestamp is ISO 8601 UTC, null if the task has
// never run (or never succeeded) in that environment.

// Tasks with a data-side `stale` flag (last_success_at vs. a per-task limit).
// Some run regardless of games (pregame weather, user profiles); others pause
// while any game is live (housekeeping, CBS quiet poll) -- their limits are
// loosened to allow for a long Sunday without a run.
export interface AdminWatchedTask {
  last_at: string | null;
  last_success_at: string | null;
  stale: boolean;
}

// Odds tracks two captures; `stale` only when neither has succeeded in 12h.
// Baseline pauses while games are live; pre-kickoff runs every tick.
export interface AdminOddsTask {
  baseline_last_at: string | null;
  baseline_last_success_at: string | null;
  prekickoff_last_at: string | null;
  prekickoff_last_success_at: string | null;
  stale: boolean;
}

// Only run during a game's live window, so an old timestamp is normal most
// of the week -- no stale flag. last_at moves on every attempt and
// last_success_at only when it worked, so a gap between them means failing.
export interface AdminLiveTask {
  last_at: string | null;
  last_success_at: string | null;
}

export interface AdminLastRun {
  odds: AdminOddsTask;
  housekeeping: AdminWatchedTask;
  cbs_picks_quiet_poll: AdminWatchedTask;
  pregame_weather_capture: AdminWatchedTask;
  user_profiles_write: AdminWatchedTask;
  // Optional: added to meta:admin after the others.
  recap_write?: AdminWatchedTask;
  sports_io_live_poll: AdminLiveTask;
  cbs_live_poll: AdminLiveTask;
  game_snapshot_capture: AdminLiveTask;
  live_game_stats_capture: AdminLiveTask;
  // Feeds the games key's leaders and details.players.
  live_player_stats_capture?: AdminLiveTask;
  // Tick every minute whether or not games are on (they only call their API
  // when there's something new), with no data-side stale flag.
  scoring_plays_refresh?: AdminLiveTask;
  win_probability_capture?: AdminLiveTask;
  // Run only when data changes (a game going final; a game's status, line,
  // score or grades), so long gaps are normal. Timestamps only.
  standings_refresh?: AdminLiveTask;
  team_profiles_write?: AdminLiveTask;
  // Bare date ("2026-09-20"), not a timestamp. Runs on the first tick after
  // Sunday 1 PM ET, live games or not.
  deadline_last_synced_sunday: string | null;
}

// An external value a loader couldn't match to a D1 row (team id, week name,
// CBS user...). One row per distinct (source, entity_type, raw_value).
export interface AdminMappingGap {
  source: string;
  entity_type: string;
  raw_value: string;
  context: string;
  first_seen_at: string;
  last_seen_at: string;
  occurrences: number;
}

// A caught failure; one row per distinct (source, message). Never ages out,
// so compare last_seen_at to now to tell whether it's still happening.
export interface AdminSystemEvent {
  source: string;
  message: string;
  first_seen_at: string;
  last_seen_at: string;
  occurrences: number;
  // Seen in the last 24h, i.e. still happening. Set by the data repo; older
  // payloads lack it, so the UI falls back to comparing last_seen_at.
  active?: boolean;
}

// `recent` is the 20 most recently seen rows; the counts include everything.
export interface AdminEventSummary<T> {
  distinct_count: number;
  total_occurrences: number;
  // system_events only: distinct failures active across all rows, not just
  // `recent`. Optional for the same reason as AdminSystemEvent.active.
  active_count?: number;
  recent: T[];
}

export interface AdminStatus {
  updated_at: string;
  last_run: AdminLastRun;
  mapping_gaps: AdminEventSummary<AdminMappingGap>;
  system_events: AdminEventSummary<AdminSystemEvent>;
}

// ---- Roster (GET/PUT/DELETE /api/admin/roster/...) -- Admin › Roster ----
// Built by the Worker (worker/roster.ts) from admin:users, meta:current's
// entry_fee and roster:{season}. Admin-only: it carries every email.

export type PaymentMethod = "venmo" | "paypal" | "cash_app" | "cash" | "other";

export interface RosterPayment {
  // Whole dollars for an entry fee, dollars and cents for a payout.
  paid_amount: number;
  // YYYY-MM-DD.
  paid_at: string | null;
  method: PaymentMethod | null;
  note: string | null;
}

export interface RosterMember {
  user_id: number;
  name: string;
  email: string | null;
  payment: RosterPayment | null;
}

export interface Roster {
  season: number;
  entry_fee: number | null;
  users_updated_at: string | null;
  // Last payment save; null before the season's first.
  updated_at: string | null;
  // Active members, by name.
  users: RosterMember[];
  // Prize money paid out (Admin › Payouts), by PayPeriod key then user id.
  payouts?: Record<string, Record<string, RosterPayment>>;
}

// ---- meta:historical (GET /api/historical) -- the Records tab ----

// A closed season's non-overall periods for one player, keyed by
// PayPeriod.key. Empty before 2025; in 2025 only the paid spots are there.
export type HistoricalPeriodResults = Record<
  string,
  { rank: number | null; score: number | null; last_place: boolean }
>;

// One player's finish in one closed season. Overall is rank/score.
export interface HistoricalStanding {
  user_id: number;
  name: string;
  rank: number;
  score: number;
  // Won the overall last place prize.
  last_place?: boolean;
  periods?: HistoricalPeriodResults;
}

// Standings only include players still on file, so ranks can skip (the
// missing ranks belong to players who left before this site existed).
// incomplete = the season is known to be missing rows (2015, 2016 --
// including the champion).
export interface HistoricalSeason {
  pool_name: string;
  incomplete: boolean;
  // The season's prize periods; null for archive seasons (2025 and
  // earlier), whose structure wasn't recorded.
  periods?: PayPeriod[] | null;
  standings: HistoricalStanding[];
}

// names has more than one entry for a tie. An unknown champion (2015, 2016)
// comes through as a single "??? unknown/missing user" name with a null score.
export interface HistoricalChampion {
  year: number;
  incomplete?: boolean;
  names: string[];
  score: number | null;
}

// Rank 1 in one non-overall period of a closed season (period_champions),
// or a last place winner (last_place, overall included). Archive seasons'
// labels are built from the key ("First Half").
export interface HistoricalPeriodChampion {
  year: number;
  period_key: string;
  label: string;
  names: string[];
  score: number | null;
}

export interface HistoricalCareer {
  user_id: number;
  name: string;
  // In this season's pool (matches the current leaderboard roster).
  is_active: boolean;
  appearances: number[];
  titles: number;
  best_finish: number;
  best_finish_years: number[];
  season_history: SeasonHistoryEntry[];
}

export interface HistoricalRecords {
  // Keyed by season year as a string ("2013"). Closed seasons only.
  years: Record<string, HistoricalSeason>;
  champions: HistoricalChampion[];
  // In year order, then the season's own period order.
  period_champions: HistoricalPeriodChampion[];
  // Empty until a season that pays last place closes. Not shown yet.
  last_place: HistoricalPeriodChampion[];
  career: HistoricalCareer[];
}

// ---- week:{season}:{weekNN}:recap (GET /api/weeks/:season/:week/recap) ----
// Reference: https://claude.ai/artifact/3ka6jtP25PpYik7reiZ2G3. The data repo
// bumps `version` on any rename or shape change; the UI only reads versions
// it was written for (RECAP_VERSION in GetRecapByWeek.ts).

export interface RecapPerson {
  user_id: number;
  name: string;
}

export type RecapCategory =
  | "pool"
  | "spread"
  | "crowd"
  | "chaos"
  | "users"
  | "teams"
  | "league"
  | "splits";

export interface RecapItem {
  // Unique in the key and stable week to week.
  id: string;
  kind: string;
  category: RecapCategory | string;
  scope: "week" | "season";
  score: number;
  // Full sentence, and the same fact in 80 characters or fewer.
  headline: string;
  short: string;
  sample_size: number | null;
  // Kind-specific; typed where a component reads it.
  data: Record<string, unknown>;
}

export interface RecapMove {
  user_id: number;
  name: string;
  rank_before: number;
  rank_after: number;
  // Positive = climbed.
  change: number;
}

export interface RecapCoverStreak {
  team: { id: number; abbr: string; name: string };
  streak_type: "cover" | "miss";
  length: number;
}

export interface RecapPoolAccuracyPoint {
  week: number;
  correct: number;
  graded: number;
  accuracy: number;
  perfect: RecapPerson[];
  winless: RecapPerson[];
}

export interface RecapChaosPoint {
  week: number;
  // The current week while it's still in progress (shows from 8 finals).
  partial: boolean;
  games_final: number;
  games_total: number;
  index: number;
  underdog_covers: number;
  ats_decided: number;
  outright_upsets: number;
  big_favorite_losses: number;
  big_favorites: number;
  pool_accuracy: number;
}

export interface WeekRecap {
  version: number;
  season: number;
  week: number;
  updated_at: string;
  week_complete: boolean;
  games_final: number;
  games_total: number;
  // Already ranked, highest first: don't re-sort.
  items: RecapItem[];
  series: {
    pool_accuracy: RecapPoolAccuracyPoint[];
    chaos: RecapChaosPoint[];
  };
  // Every leaderboard move of 3+ places vs last week (empty in week 1).
  movers: RecapMove[];
  // Every team on an active cover/miss streak of 3+.
  cover_streaks: RecapCoverStreak[];
}

// ---- Survey banner (GET /api/survey, GET/PUT /api/admin/survey) ----
// The site-wide survey strip's settings, stored by the Worker in its own
// namespace (worker/survey.ts). The public route serves only an active one.
export interface PublicSurvey {
  // Changes with the link. A dismissal (for one visit) is kept per id.
  id: string;
  url: string;
  ends_at: string | null;
}

export interface SurveyConfig extends PublicSurvey {
  enabled: boolean;
  updated_at: string;
}

export interface SurveyInput {
  url: string;
  enabled: boolean;
  ends_at: string | null;
}
