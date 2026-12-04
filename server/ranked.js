// Ranked rating: team Elo on hidden MMR, shown as tiers + divisions.
export const START_MMR = 1000;
export const BOT_MMR = { easy: 800, normal: 950, hard: 1100 };
export const TIERS = [
  { name: 'Iron', min: -Infinity, color: '#8a8f99' },
  { name: 'Bronze', min: 900, color: '#c07a3a' },
  { name: 'Silver', min: 1100, color: '#c8d2e0' },
  { name: 'Gold', min: 1300, color: '#f2c45a' },
  { name: 'Platinum', min: 1500, color: '#5fd6c8' },
  { name: 'Diamond', min: 1700, color: '#7ab4ff' },
  { name: 'Eternal', min: 1900, color: '#ff7ad8' },
];
const DIVS = ['IV', 'III', 'II', 'I'];

export function rankOf(mmr, games = 1) {
  if (!games) return { tier: 'Unranked', div: '', label: 'Unranked', color: '#667', points: 0 };
  let i = TIERS.length - 1;
  while (i > 0 && mmr < TIERS[i].min) i--;
  const t = TIERS[i];
  if (t.name === 'Eternal') return { tier: t.name, div: '', label: `Eternal ${Math.round(mmr - t.min)} pts`, color: t.color, points: Math.round(mmr - t.min) };
  const lo = i === 0 ? 700 : t.min, hi = TIERS[i + 1].min;
  const span = (hi - lo) / 4;
  const d = Math.max(0, Math.min(3, Math.floor((mmr - lo) / span)));
  const points = Math.max(0, Math.min(99, Math.round(((mmr - lo) - d * span) / span * 100)));
  return { tier: t.name, div: DIVS[d], label: `${t.name} ${DIVS[d]}`, color: t.color, points };
}

// players: [{ team, mmr, games, bot }]; returns per-player delta (0 for bots).
export function eloDeltas(players, winner) {
  const avg = (t) => { const p = players.filter((x) => x.team === t); return p.reduce((s, x) => s + x.mmr, 0) / Math.max(1, p.length); };
  const A = [avg(0), avg(1)];
  return players.map((p) => {
    if (p.bot) return 0;
    const exp = 1 / (1 + 10 ** ((A[1 - p.team] - A[p.team]) / 400));
    const K = p.games < 10 ? 48 : p.games < 30 ? 32 : 24;
    const won = p.team === winner ? 1 : 0;
    let d = Math.round(K * (won - exp));
    if (won && d < 5) d = 5;
    if (!won && d > -5) d = -5;
    return d;
  });
}
