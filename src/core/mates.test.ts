import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Position } from "chessops/chess";
import { makeFen, parseFen } from "chessops/fen";
import { Chess } from "chessops/chess";
import type { NormalMove } from "chessops/types";
import { makeUci, parseUci } from "chessops/util";
import {
  advance,
  escapeSquares,
  exampleLine,
  MATE_PATTERNS,
  nextPuzzle,
  parsePuzzles,
  positionAt,
  solveHint,
  solvePosition,
  solverMove,
  solveSans,
  solveTurn,
  sortPatterns,
  startSolve,
} from "./mates";

const puzzles = parsePuzzles(readFileSync("data/mates/puzzles.tsv", "utf8"));

function* legalMoves(pos: Position): Generator<NormalMove> {
  for (const [from, dests] of pos.allDests()) {
    for (const to of dests) {
      const promotes = pos.board.get(from)!.role === "pawn" && (to < 8 || to >= 56);
      if (promotes) for (const promotion of ["queen", "knight"] as const) yield { from, to, promotion };
      else yield { from, to };
    }
  }
}

function after(pos: Position, move: NormalMove): Position {
  const next = pos.clone();
  next.play(move);
  return next;
}

/** Whether the side to move can force mate within `n` moves. */
function canMate(pos: Position, n: number): boolean {
  if (n === 0) return false;
  for (const m of legalMoves(pos)) if (isLost(after(pos, m), n - 1)) return true;
  return false;
}

/** Whether the side to move is mated now, or within `n` more moves of the attacker. */
function isLost(pos: Position, n: number): boolean {
  if (pos.isCheckmate()) return true;
  if (n === 0 || pos.isStalemate()) return false;
  for (const m of legalMoves(pos)) if (!canMate(after(pos, m), n)) return false;
  return true;
}

const fromFen = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap());

/** Whether each attacking move in `moves` still forces mate on schedule and the last one mates. */
function forcesMate(start: Position, moves: string[]): boolean {
  const pos = start.clone();
  for (const [i, uci] of moves.entries()) {
    const move = parseUci(uci)!;
    if (!pos.isLegal(move)) return false;
    pos.play(move);
    if (i % 2 === 0 && !isLost(pos, (moves.length - 1 - i) / 2)) return false;
  }
  return pos.isCheckmate();
}

describe("pattern examples", () => {
  it.each(MATE_PATTERNS.map((p) => [p.name, p] as const))("%s is a forced mate with one solution", (_, p) => {
    const moves = p.moves.split(" ");
    const n = (moves.length + 1) / 2;
    const start = positionAt(exampleLine(p, "white"), 0);
    expect(forcesMate(start, moves)).toBe(true);
    expect(canMate(start, n - 1)).toBe(false);
    const first = [...legalMoves(start)].filter((m) => isLost(after(start, m), n - 1)).map(makeUci);
    expect(first).toEqual([moves[0]]);
  });

  it.each(MATE_PATTERNS.map((p) => [p.name, p] as const))("%s has no unnecessary piece", (_, p) => {
    const start = positionAt(exampleLine(p, "white"), 0);
    for (const [square, piece] of start.board) {
      if (piece.role === "king") continue;
      const setup = start.toSetup();
      setup.board.take(square);
      const without = fromFen(makeFen(setup));
      const same = without.isOk && forcesMate(without.value, p.moves.split(" "));
      expect(same, `${p.name} without the ${piece.color} ${piece.role}`).toBe(false);
    }
  });

  it("can be shown with Black attacking", () => {
    for (const p of MATE_PATTERNS) {
      const line = exampleLine(p, "black");
      expect(positionAt(line, 0).turn).toBe("black");
      const end = positionAt(line, line.moves.length);
      expect(end.isCheckmate() && end.turn === "white", p.name).toBe(true);
    }
  });
});

describe("bundled puzzles", () => {
  it("are legal, end in mate, and cover every pattern", () => {
    const counts = new Map<string, number>();
    for (const p of puzzles) {
      const pos = positionAt(p, 0);
      for (const uci of p.moves) {
        const move = parseUci(uci)!;
        expect(pos.isLegal(move), `${p.id} ${uci}`).toBe(true);
        pos.play(move);
      }
      expect(pos.isCheckmate(), p.id).toBe(true);
      expect(p.moves.length % 2, p.id).toBe(0);
      for (const id of p.patterns) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual(MATE_PATTERNS.map((p) => p.id).sort());
    expect(Math.min(...counts.values())).toBeGreaterThanOrEqual(200);
  });
});

describe("pattern order", () => {
  const counts = JSON.parse(readFileSync("data/mates/counts.json", "utf8")) as Record<string, number>;

  it("sorts by Lichess puzzle count or by name", () => {
    expect(Object.keys(counts).sort()).toEqual(MATE_PATTERNS.map((p) => p.id).sort());
    const common = sortPatterns(counts, "common").map((p) => counts[p.id]);
    expect(common).toEqual([...common].sort((a, b) => b - a));
    expect(sortPatterns(counts, "common")[0].id).toBe("backRankMate");
    expect(sortPatterns(counts, "name")[0].id).toBe("anastasiaMate");
  });
});

describe("solving", () => {
  const smothered = exampleLine(
    MATE_PATTERNS.find((p) => p.id === "smotheredMate")!,
    "white",
  );

  it("plays a line to mate", () => {
    let s = startSolve(smothered);
    expect(s.solver).toBe("white");
    for (const uci of ["f7h6", "c4g8", "h6f7"]) {
      s = solverMove(s, uci);
      if (solveTurn(s) === "opponent") s = advance(s);
    }
    expect(solveTurn(s)).toBe("done");
    expect(s.grade).toBe("good");
    expect(solveSans(s)).toEqual(["Nh6+", "Kh8", "Qg8+", "Rxg8", "Nf7#"]);
    expect(escapeSquares(solvePosition(s))).toEqual({ blocked: ["g7", "h7", "g8"], covered: [] });
  });

  it("starts a puzzle with the opponent's move", () => {
    const s = startSolve(puzzles[0]);
    expect(solveTurn(s)).toBe("opponent");
    expect(solveTurn(advance(s))).toBe("solver");
    expect(positionAt(puzzles[0], 1).turn).toBe(s.solver);
  });

  it("grades mistakes and hints", () => {
    const s = startSolve(smothered);
    const wrong = solverMove(s, "c4c8");
    expect(wrong).toMatchObject({ ply: 0, wrong: "c4c8", grade: "again" });
    expect(solverMove(wrong, "f7h6")).toMatchObject({ ply: 1, wrong: undefined, grade: "again" });
    expect(solveHint(s).grade).toBe("hard");
    expect(solveHint(solveHint(s))).toMatchObject({ hintLevel: 2, grade: "again" });
  });

  it("accepts a different move that mates", () => {
    const line = { fen: "6k1/5ppp/8/8/8/8/8/RR4K1 w - - 0 1", moves: ["a1a8"] };
    const s = solverMove(startSolve(line), "b1b8");
    expect(solveTurn(s)).toBe("done");
    expect(s.grade).toBe("good");
    expect(solveSans(s)).toEqual(["Rb8#"]);
    expect(solvePosition(s).isCheckmate()).toBe(true);
  });

  it("offers new puzzles first, then repeats", () => {
    const [a, b, c] = puzzles;
    const pool = [a, b, c];
    expect(nextPuzzle(pool, new Set())).toBe(a);
    expect(nextPuzzle(pool, new Set([a.id]), a.id)).toBe(b);
    const all = new Set([a.id, b.id, c.id]);
    expect(nextPuzzle(pool, all, b.id)).toBe(c);
    expect(nextPuzzle(pool, all, c.id)).toBe(a);
  });
});
