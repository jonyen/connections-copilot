// Serves the static prototype (dist/) and a live /puzzle.json built from
// today's NYT Connections. Only words and their starting order are returned.
// POST /guess checks four tiles; a group's title is returned only once it is solved.
import { checkGuess, easternDate, parseGroups, parsePuzzle } from '../src/puzzle.js';

const CACHE_ORIGIN = 'https://connections.jonyen.com/_puzzle/';
const ANSWERS_ORIGIN = 'https://connections.jonyen.com/_answers/';

async function fetchNyt(date, fetchFn) {
  const res = await fetchFn(`https://www.nytimes.com/svc/connections/v2/${date}.json`);
  if (!res.ok) throw new Error(`NYT HTTP ${res.status}`);
  return res.json();
}

function json(body, status, cacheControl) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cacheControl },
  });
}

export async function puzzleResponse({ fetchFn = fetch, cache, now = new Date() } = {}) {
  const date = easternDate(now);
  const key = new Request(`${CACHE_ORIGIN}${date}.json`);
  const hit = cache && await cache.match(key);
  if (hit) return hit;

  let puzzle;
  try {
    puzzle = parsePuzzle(await fetchNyt(date, fetchFn));
  } catch (err) {
    console.error(`puzzle ${date}: ${err.message}`);
    return json({ error: 'Today\'s puzzle is unavailable.' }, 503, 'no-store');
  }
  // The cache key carries the date, so a long edge TTL never serves yesterday's board.
  const out = json(puzzle, 200, 'public, max-age=300, s-maxage=86400');
  if (cache) await cache.put(key, out.clone());
  return out;
}

const validPositions = p => Array.isArray(p) && p.length === 4 && new Set(p).size === 4 &&
  p.every(n => Number.isInteger(n) && n >= 0 && n <= 15);

export async function guessResponse(request, { fetchFn = fetch, cache, now = new Date() } = {}) {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405, 'no-store');
  const body = await request.json().catch(() => null);
  if (!validPositions(body?.positions)) return json({ error: 'Send four different tile positions.' }, 400, 'no-store');

  // Yesterday stays playable for a page left open past midnight Eastern.
  const today = easternDate(now);
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);
  const { date } = body;
  if (date !== today && date !== yesterday) return json({ error: 'That puzzle is closed.' }, 400, 'no-store');

  try {
    const key = new Request(`${ANSWERS_ORIGIN}${date}.json`);
    const hit = cache && await cache.match(key);
    let groups;
    if (hit) groups = await hit.json();
    else {
      groups = parseGroups(await fetchNyt(date, fetchFn));
      if (cache) await cache.put(key, json(groups, 200, 'public, s-maxage=86400'));
    }
    return json(checkGuess(groups, body.positions), 200, 'no-store');
  } catch (err) {
    console.error(`guess ${date}: ${err.message}`);
    return json({ error: 'Could not check that guess.' }, 503, 'no-store');
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/puzzle.json') return puzzleResponse({ cache: caches.default });
    if (pathname === '/guess') return guessResponse(request, { cache: caches.default });
    return env.ASSETS.fetch(request);
  },
};
