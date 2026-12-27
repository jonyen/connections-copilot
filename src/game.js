// Guess tracking for one play-through. Answers stay on the server: this only
// records what /guess said about each set of four tiles. Attempts are unlimited.
const SQUARES = ['🟨', '🟩', '🟦', '🟪'];
export const GROUP_SIZE = 4;

export const createGame = () => ({ solved: [], tried: new Set(), rows: [], pending: false });

const keyOf = ids => [...ids].sort((a, b) => a - b).join(',');

export const isWon = game => game.solved.length === 4;
export const alreadyTried = (game, ids) => game.tried.has(keyOf(ids));
export const canSubmit = (game, ids) => !isWon(game) && !game.pending && ids.length === GROUP_SIZE;

// Records a server verdict and returns the message to show: the guess's colors, then the outcome.
export function recordGuess(game, ids, verdict) {
  const row = verdict.colors.map(level => SQUARES[level]).join('');
  game.tried.add(keyOf(ids));
  game.rows.push(row);
  if (verdict.result === 'correct') {
    game.solved.push(verdict.level);
    return `${row} ${verdict.title}`;
  }
  return `${row} ${verdict.result === 'one-away' ? 'One away' : 'Not a group'}`;
}

export async function submitGuess(date, positions, fetchFn = fetch) {
  const res = await fetchFn('guess', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ date, positions }),
  });
  if (!res.ok) throw new Error(`guess HTTP ${res.status}`);
  const verdict = await res.json();
  if (!['correct', 'one-away', 'wrong'].includes(verdict?.result) || verdict.colors?.length !== GROUP_SIZE) throw new Error('bad verdict');
  return verdict;
}
