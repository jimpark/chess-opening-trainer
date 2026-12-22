import { parsePuzzles, type MatePuzzle } from "./core/mates";

let puzzles: Promise<MatePuzzle[]> | undefined;

/** The bundled mating puzzles, sorted by rating. Loaded on first use, apart from the main bundle. */
export function matePuzzles(): Promise<MatePuzzle[]> {
  puzzles ??= import("../data/mates/puzzles.tsv?raw").then((m) => parsePuzzles(m.default));
  return puzzles;
}
