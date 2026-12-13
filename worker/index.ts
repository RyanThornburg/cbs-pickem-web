import { verifyAdmin } from "./access.ts";
import { checkPipeline } from "./pipelineAlert.ts";
import {
  buildRoster,
  parsePayment,
  savePayment,
  savePayout,
} from "./roster.ts";
import {
  activeSurvey,
  parseSurveyInput,
  readSurvey,
  saveSurvey,
} from "./survey.ts";

const WEEK_RESOURCE_PATTERN =
  /^\/api\/weeks\/(\d+)\/(\d+)\/(games|leaderboard|odds|trends|recap)$/;
const SEASON_RESOURCE_PATTERN = /^\/api\/season\/(\d+)\/(trends|standings)$/;
const TEAM_PROFILE_PATTERN = /^\/api\/teams\/(\d+)\/(\d+)$/;
const USER_SEASON_PATTERN = /^\/api\/users\/(\d+)\/season\/(\d+)$/;
const GAME_DETAILS_PATTERN = /^\/api\/games\/(\d+)\/(\d+)\/details$/;
const ROSTER_PATTERN = /^\/api\/admin\/roster\/(\d{4})$/;
const ROSTER_USER_PATTERN = /^\/api\/admin\/roster\/(\d{4})\/(\d+)$/;
const PAYOUT_PATTERN =
  /^\/api\/admin\/roster\/(\d{4})\/payouts\/([a-z][a-z0-9_]{0,39})\/(\d+)$/;
// KV caches reads at the edge for 60s by default. The games key carries live
// scores, so cache it for Cloudflare's 30s minimum instead.
const GAMES_CACHE_TTL_SECONDS = 30;

export default {
  async fetch(request, env, _ctx): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    // Bookmarkable logout: Access owns /cdn-cgi/access/logout on this
    // hostname and clears its session cookie there.
    if (pathname === "/logout") {
      return Response.redirect(`${url.origin}/cdn-cgi/access/logout`, 302);
    }

    if (!pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    try {
      if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) {
        return await handleAdmin(request, env, pathname);
      }

      if (pathname === "/api/meta") {
        return await respondWithKvJson(env, "meta:current");
      }

      // The survey banner's settings, only while a survey is showing. A
      // short browser cache: every page load asks.
      if (pathname === "/api/survey") {
        const survey = activeSurvey(await readSurvey(env.ALERT_KV));
        return jsonResponse({ survey }, 200, {
          "cache-control": "public, max-age=60",
        });
      }

      if (pathname === "/api/historical") {
        return await respondWithKvJson(env, "meta:historical");
      }

      const weekMatch = pathname.match(WEEK_RESOURCE_PATTERN);
      if (weekMatch) {
        const [, season, week, resource] = weekMatch;
        const weekPadded = week.padStart(2, "0");
        if (resource === "games") {
          return await respondWithKvJson(
            env,
            `week:${season}:${weekPadded}:games`,
            NO_STORE,
            GAMES_CACHE_TTL_SECONDS
          );
        }
        return await respondWithKvJson(
          env,
          `week:${season}:${weekPadded}:${resource}`
        );
      }

      const seasonMatch = pathname.match(SEASON_RESOURCE_PATTERN);
      if (seasonMatch) {
        const [, season, resource] = seasonMatch;
        return await respondWithKvJson(env, `season:${season}:${resource}`);
      }

      const teamMatch = pathname.match(TEAM_PROFILE_PATTERN);
      if (teamMatch) {
        const [, season, teamId] = teamMatch;
        return await respondWithKvJson(env, `team:${season}:${teamId}`);
      }

      const userSeasonMatch = pathname.match(USER_SEASON_PATTERN);
      if (userSeasonMatch) {
        const [, userId, season] = userSeasonMatch;
        return await respondWithKvJson(env, `user:${userId}:season:${season}`);
      }

      const gameDetailsMatch = pathname.match(GAME_DETAILS_PATTERN);
      if (gameDetailsMatch) {
        const [, season, gameId] = gameDetailsMatch;
        return await respondWithKvJson(env, `game:${season}:${gameId}:details`);
      }

      return notFound();
    } catch (error) {
      console.error(
        JSON.stringify({
          message: "worker request failed",
          path: pathname,
          error: error instanceof Error ? error.message : String(error),
        })
      );
      return jsonResponse({ error: "internal_error" }, 500);
    }
  },

  // Cron trigger (wrangler.jsonc): emails when the data pipeline stops.
  async scheduled(_controller, env, ctx): Promise<void> {
    ctx.waitUntil(checkPipeline(env));
  },
} satisfies ExportedHandler<Env>;

// Auth runs before route matching so an unauthenticated caller gets the same
// 401 for every /api/admin/* path, real or not.
async function handleAdmin(
  request: Request,
  env: Env,
  pathname: string
): Promise<Response> {
  const email = await verifyAdmin(request, env);
  if (!email) {
    return jsonResponse({ error: "unauthorized" }, 401, NO_STORE);
  }

  if (pathname === "/api/admin/me") {
    return jsonResponse({ admin: true, email }, 200, NO_STORE);
  }

  if (pathname === "/api/admin/status") {
    return await respondWithKvJson(env, "meta:admin", NO_STORE);
  }

  if (pathname === "/api/admin/survey") {
    if (request.method === "GET") {
      return jsonResponse(
        { survey: await readSurvey(env.ALERT_KV) },
        200,
        NO_STORE
      );
    }
    if (request.method === "PUT") return await handleSurveyWrite(request, env);
    return notFound(NO_STORE);
  }

  const rosterMatch = pathname.match(ROSTER_PATTERN);
  if (rosterMatch && request.method === "GET") {
    const roster = await buildRoster(env.PICKEM_KV, Number(rosterMatch[1]));
    return roster ? jsonResponse(roster, 200, NO_STORE) : notFound(NO_STORE);
  }

  const rosterUserMatch = pathname.match(ROSTER_USER_PATTERN);
  if (
    rosterUserMatch &&
    (request.method === "PUT" || request.method === "DELETE")
  ) {
    return await handleRosterWrite(request, env, {
      season: Number(rosterUserMatch[1]),
      userId: Number(rosterUserMatch[2]),
    });
  }

  const payoutMatch = pathname.match(PAYOUT_PATTERN);
  if (
    payoutMatch &&
    (request.method === "PUT" || request.method === "DELETE")
  ) {
    return await handleRosterWrite(request, env, {
      season: Number(payoutMatch[1]),
      periodKey: payoutMatch[2],
      userId: Number(payoutMatch[3]),
    });
  }

  return notFound(NO_STORE);
}

// Saves (PUT) or clears (DELETE) one member's entry fee payment, or, with a
// `periodKey`, one winner's payout for that prize. On top of the Access
// check, a write must come from this site's own page (Origin), and a PUT
// must be JSON, which a plain cross-site form can't send.
async function handleRosterWrite(
  request: Request,
  env: Env,
  {
    season,
    userId,
    periodKey,
  }: { season: number; userId: number; periodKey?: string }
): Promise<Response> {
  const forbidden = checkOrigin(request);
  if (forbidden) return forbidden;

  let payment = null;
  if (request.method === "PUT") {
    const body = await readJsonBody(request);
    if (body instanceof Response) return body;
    const parsed = parsePayment(body.value, {
      cents: periodKey !== undefined,
    });
    if (typeof parsed === "string") {
      return jsonResponse({ error: parsed }, 400, NO_STORE);
    }
    payment = parsed;
  }

  const roster =
    periodKey === undefined
      ? await savePayment(env.PICKEM_KV, season, userId, payment)
      : await savePayout(env.PICKEM_KV, season, periodKey, userId, payment);
  if (!roster) return notFound(NO_STORE);
  const what = periodKey === undefined ? "roster payment" : "payout";
  console.log(
    JSON.stringify({
      message: `${what} ${payment ? "saved" : "cleared"}`,
      season,
      user_id: userId,
      ...(periodKey !== undefined && { period: periodKey }),
    })
  );
  return jsonResponse(roster, 200, NO_STORE);
}

// Saves the survey banner's settings (Admin › Survey), with the same
// Origin and JSON checks as a roster write, and answers with what's stored.
async function handleSurveyWrite(
  request: Request,
  env: Env
): Promise<Response> {
  const forbidden = checkOrigin(request);
  if (forbidden) return forbidden;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;
  const input = parseSurveyInput(body.value);
  if (typeof input === "string") {
    return jsonResponse({ error: input }, 400, NO_STORE);
  }
  const survey = await saveSurvey(env.ALERT_KV, input);
  console.log(
    JSON.stringify({
      message: "survey saved",
      enabled: survey.enabled,
      ends_at: survey.ends_at,
    })
  );
  return jsonResponse({ survey }, 200, NO_STORE);
}

// On top of the Access check, every write must come from this site's own
// page (Origin)...
function checkOrigin(request: Request): Response | null {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return jsonResponse({ error: "forbidden" }, 403, NO_STORE);
  }
  return null;
}

// ...and carry a JSON body, which a plain cross-site form can't send.
async function readJsonBody(
  request: Request
): Promise<{ value: unknown } | Response> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return jsonResponse({ error: "expected JSON" }, 415, NO_STORE);
  }
  try {
    return { value: await request.json() };
  } catch {
    return jsonResponse({ error: "body isn't valid JSON" }, 400, NO_STORE);
  }
}

// For admin responses (never cached by the browser or the edge) and live
// games data (the client polls it, so a browser-cached copy would go stale).
const NO_STORE = { "cache-control": "no-store" };

async function respondWithKvJson(
  env: Env,
  key: string,
  extraHeaders?: Record<string, string>,
  cacheTtl?: number
): Promise<Response> {
  const value = await env.PICKEM_KV.get(key, { type: "json", cacheTtl });
  if (value === null) {
    return notFound(extraHeaders);
  }
  return jsonResponse(value, 200, extraHeaders);
}

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

function notFound(extraHeaders?: Record<string, string>): Response {
  return jsonResponse({ error: "not_found" }, 404, extraHeaders);
}
