// Guess tracking for one play-through. Answers stay on the server: this only
// records what /guess said about each set of four tiles.
export const MAX_MISTAKES = 4;
export const GROUP_SIZE = 4;

export const createGame = () => ({ mistakes: 0, solved: [], tried: new Set(), pending: false });

const keyOf = ids => [...ids].sort((a, b) => a - b).join(',');

export const isWon = game => game.solved.length === 4;
export const isOver = game => isWon(game) || game.mistakes >= MAX_MISTAKES;
export const alreadyTried = (game, ids) => game.tried.has(keyOf(ids));
export const canSubmit = (game, ids) => !isOver(game) && !game.pending && ids.length === GROUP_SIZE;

// Records a server verdict and returns the message to show.
export function recordGuess(game, ids, verdict) {
  game.tried.add(keyOf(ids));
  if (verdict.result === 'correct') {
    game.solved.push({ level: verdict.level, title: verdict.title, ids: [...ids] });
    return isWon(game) ? `${verdict.title} · Solved!` : verdict.title;
  }
  game.mistakes++;
  if (isOver(game)) return 'Out of guesses';
  return verdict.result === 'one-away' ? 'One away' : 'Not a group';
}

export async function submitGuess(date, positions, fetchFn = fetch) {
  const res = await fetchFn('guess', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ date, positions }),
  });
  if (!res.ok) throw new Error(`guess HTTP ${res.status}`);
  const verdict = await res.json();
  if (!['correct', 'one-away', 'wrong'].includes(verdict?.result)) throw new Error('bad verdict');
  return verdict;
}
