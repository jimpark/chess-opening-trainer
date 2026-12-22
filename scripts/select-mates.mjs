#!/usr/bin/env node
// Selects practice puzzles for each mating pattern from the Lichess puzzle database (CC0) and
// writes data/mates/puzzles.tsv. It also counts every puzzle of each pattern, as a measure of how
// common the pattern is, in data/mates/counts.json. The app reads these files; it makes no network
// calls.
//
// Lichess tags each puzzle with its patterns. Of the well-rated, much-played puzzles of a pattern,
// the script takes up to PER_PATTERN, with a share for each mate length so that long mates appear
// too. Within a length it spreads the choice evenly over the ratings, from easy to hard.
//
// Download lichess_db_puzzle.csv.zst from https://database.lichess.org/#puzzles, then:
//   zstdcat lichess_db_puzzle.csv.zst | node scripts/select-mates.mjs

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const PER_PATTERN = 200;
/** Share of each mate length: in 1, 2, 3, and 4 or more. */
const SHARES = [40, 70, 60, 30];
/** Order used to fill a pattern when a length has fewer puzzles than its share. */
const FILL = [1, 2, 0, 3];

/** Pattern tag to puzzles, by mate length bucket. */
const pools = new Map();
/** Pattern tag to the number of puzzles in the whole database. */
const totals = {};
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
for await (const line of lines) {
  if (!line.includes("Mate ") && !line.includes("Mate,")) continue;
  const [id, fen, moves, rating, deviation, popularity, plays, themes] = line.split(",");
  const patterns = themes.split(" ").filter((t) => t.endsWith("Mate"));
  for (const p of patterns) totals[p] = (totals[p] ?? 0) + 1;
  const length = /mateIn(\d)/.exec(themes)?.[1];
  if (patterns.length === 0 || !length) continue;
  if (Number(popularity) < 90 || Number(deviation) > 90 || Number(plays) < 500) continue;
  // The board promotes to a queen, so skip puzzles whose solver underpromotes.
  if (moves.split(" ").some((m, i) => i % 2 === 1 && /[nbr]$/.test(m) && m.length === 5)) continue;
  const puzzle = { id, fen, moves, rating: Number(rating), patterns };
  for (const p of patterns) {
    if (!pools.has(p)) pools.set(p, [[], [], [], []]);
    pools.get(p)[Math.min(Number(length), 4) - 1].push(puzzle);
  }
}

/** `n` items spread evenly over `sorted`. */
function spread(sorted, n) {
  if (sorted.length <= n) return sorted;
  return Array.from({ length: n }, (_, i) => sorted[Math.floor(((i + 0.5) * sorted.length) / n)]);
}

const chosen = new Map();
for (const [pattern, buckets] of [...pools].sort(([a], [b]) => (a < b ? -1 : 1))) {
  for (const b of buckets) b.sort((x, y) => x.rating - y.rating || (x.id < y.id ? -1 : 1));
  const counts = buckets.map((b, i) => Math.min(b.length, SHARES[i]));
  for (const i of FILL) {
    const missing = PER_PATTERN - counts.reduce((a, b) => a + b, 0);
    counts[i] = Math.min(buckets[i].length, counts[i] + missing);
  }
  for (const [i, b] of buckets.entries()) for (const p of spread(b, counts[i])) chosen.set(p.id, p);
  console.log(`${pattern}: ${counts.join(" + ")}`);
}

if (chosen.size === 0) {
  console.error("No puzzles on standard input. See the usage at the top of this script.");
  process.exit(1);
}

const rows = [...chosen.values()]
  .sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1))
  .map((p) => [p.id, p.rating, p.patterns.join(" "), p.fen, p.moves].join("\t"));
writeFileSync(join(root, "data/mates/puzzles.tsv"), ["id\trating\tpatterns\tfen\tmoves", ...rows].join("\n") + "\n");
const counts = Object.fromEntries(Object.entries(totals).sort((a, b) => b[1] - a[1]));
writeFileSync(join(root, "data/mates/counts.json"), JSON.stringify(counts, null, 2) + "\n");
console.log(`${rows.length} puzzles`);
