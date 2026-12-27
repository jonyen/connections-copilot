const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function easternDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

export function parsePuzzle(nyt) {
  if (nyt?.status !== 'OK') throw new Error(`bad status: ${nyt?.status}`);
  const cards = (nyt.categories ?? []).flatMap(c => c.cards ?? []);
  if (cards.length !== 16) throw new Error(`expected 16 cards, got ${cards.length}`);
  const words = new Array(16);
  for (const c of cards) {
    if (typeof c.content !== 'string' || !c.content.trim()) throw new Error('empty card content');
    if (!Number.isInteger(c.position) || c.position < 0 || c.position > 15 || words[c.position]) {
      throw new Error(`bad or duplicate position: ${c.position}`);
    }
    words[c.position] = c.content.trim().toUpperCase();
  }
  if (!Number.isInteger(nyt.id) || !DATE_RE.test(nyt.print_date)) throw new Error('bad id or date');
  return { id: nyt.id, date: nyt.print_date, words };
}

// Server-side only: the four groups in NYT difficulty order (0 = yellow … 3 = purple).
export function parseGroups(nyt) {
  parsePuzzle(nyt); // validates cards and positions
  if (nyt.categories.length !== 4 || nyt.categories.some(c => c.cards?.length !== 4 || typeof c.title !== 'string')) {
    throw new Error('expected 4 titled groups of 4');
  }
  return nyt.categories.map(c => ({ title: c.title, positions: c.cards.map(k => k.position) }));
}

// `colors` lists the guess's color levels sorted, so it says how many of each
// color were picked but not which tile is which.
export function checkGuess(groups, positions) {
  const hits = groups.map(g => g.positions.filter(p => positions.includes(p)).length);
  const colors = hits.flatMap((n, level) => Array(n).fill(level));
  const level = hits.indexOf(4);
  if (level !== -1) return { result: 'correct', colors, level, title: groups[level].title };
  return { result: hits.includes(3) ? 'one-away' : 'wrong', colors };
}

export function validPuzzleFile(p) {
  return !!p && Number.isInteger(p.id) && DATE_RE.test(p.date) && Array.isArray(p.words) &&
    p.words.length === 16 && p.words.every(w => typeof w === 'string' && w.trim() !== '');
}

export async function loadPuzzle(fetchFn = fetch, url = 'puzzle.json') {
  try {
    const res = await fetchFn(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const p = await res.json();
    return validPuzzleFile(p) ? p : null;
  } catch {
    return null;
  }
}

export function puzzleLabel(p) {
  const d = new Date(`${p.date}T12:00:00Z`);
  const md = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `Connections #${p.id} · ${md}`;
}
