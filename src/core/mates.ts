import { Chess, type Position } from "chessops/chess";
import { kingAttacks } from "chessops/attacks";
import { makeFen, parseFen } from "chessops/fen";
import { makeSan } from "chessops/san";
import type { Color } from "chessops/types";
import { makeSquare, parseUci } from "chessops/util";
import { normalizeUci } from "./book";
import type { Grade } from "./quiz";

/** A mating pattern with a minimal example, in which White attacks. */
export interface MatePattern {
  /** The Lichess puzzle tag. */
  id: string;
  name: string;
  description: string;
  /**
   * The start of the forced mate. Only the pieces that the mate needs are on the board, plus a white
   * king, which every legal position has. mates.test.ts checks both.
   */
  fen: string;
  /** Moves from `fen` to mate, in UCI. White moves first and last. */
  moves: string;
}

export const MATE_PATTERNS: readonly MatePattern[] = [
  {
    id: "anastasiaMate",
    name: "Anastasia's mate",
    description:
      "A knight takes away the king's escape squares while a rook or queen mates along the edge of the board. The king's own pawn blocks the last square.",
    fen: "5rk1/6pp/8/3N3Q/8/3R4/8/6K1 w - - 0 1",
    moves: "d5e7 g8h8 h5h7 h8h7 d3h3",
  },
  {
    id: "arabianMate",
    name: "Arabian mate",
    description: "A rook mates a king in the corner. The knight protects the rook and covers the other escape square.",
    fen: "5bk1/R7/8/3N4/8/8/8/6K1 w - - 0 1",
    moves: "d5f6 g8h8 a7h7",
  },
  {
    id: "backRankMate",
    name: "Back rank mate",
    description: "A rook or queen mates along the back rank. The king's own pawns block its way out.",
    fen: "3r2k1/5ppp/8/8/8/8/4Q3/4R1K1 w - - 0 1",
    moves: "e2e8 d8e8 e1e8",
  },
  {
    id: "balestraMate",
    name: "Balestra mate",
    description: "A bishop gives mate while the queen, a knight's move from the king, covers the other escape squares.",
    fen: "6k1/8/8/4B3/8/8/2Q5/6K1 w - - 0 1",
    moves: "c2g6 g8f8 e5d6",
  },
  {
    id: "blindSwineMate",
    name: "Blind swine mate",
    description: "Two rooks on the seventh rank mate a castled king, whose own rook blocks its escape.",
    fen: "5rk1/RR6/8/8/8/8/8/6K1 w - - 0 1",
    moves: "b7g7 g8h8 g7h7 h8g8 a7g7",
  },
  {
    id: "bodenMate",
    name: "Boden's mate",
    description: "Two bishops on crossing diagonals mate a king that is blocked in by its own pieces.",
    fen: "2kr4/1p1n4/8/8/2B2B2/5Q2/8/1K6 w - - 0 1",
    moves: "f3c6 b7c6 c4a6",
  },
  {
    id: "cornerMate",
    name: "Corner mate",
    description: "A rook or queen confines the king to the corner, and a knight gives mate.",
    fen: "8/6k1/3Q4/4N3/8/8/8/6K1 w - - 0 1",
    moves: "d6g6 g7h8 e5f7",
  },
  {
    id: "doubleBishopMate",
    name: "Double bishop mate",
    description: "Two bishops on neighboring diagonals mate a king that is blocked in by its own piece.",
    fen: "7k/3n3p/8/6B1/2B5/8/8/1K3R2 w - - 0 1",
    moves: "f1f8 d7f8 g5f6",
  },
  {
    id: "dovetailMate",
    name: "Dovetail mate",
    description:
      "A protected queen mates from the square diagonally next to the king. The king's own pieces block the two squares the queen does not cover.",
    fen: "8/1p6/p1k5/3R4/6Q1/8/8/6K1 w - - 0 1",
    moves: "g4c4 c6b6 c4c5",
  },
  {
    id: "epauletteMate",
    name: "Epaulette mate",
    description: "The king's own pieces stand on both sides of it, like epaulettes, and block its escape.",
    fen: "3r1rk1/8/8/8/3B4/8/3Q4/6K1 w - - 0 1",
    moves: "d2g5 g8f7 g5f6 f7e8 f6e6",
  },
  {
    id: "hookMate",
    name: "Hook mate",
    description:
      "A rook mates next to the king. A knight protects the rook, a pawn protects the knight, and an enemy pawn blocks the king.",
    fen: "6k1/6p1/6N1/5P2/8/8/8/1K2R3 w - - 0 1",
    moves: "e1e8 g8f7 e8f8",
  },
  {
    id: "killBoxMate",
    name: "Kill box mate",
    description:
      "A rook mates next to the king. The queen protects it diagonally, and together they close a 3 by 3 box.",
    fen: "8/6k1/5R2/8/8/7Q/8/6K1 w - - 0 1",
    moves: "h3h6 g7g8 f6f8",
  },
  {
    id: "morphysMate",
    name: "Morphy's mate",
    description: "A bishop mates a king in the corner while a rook covers the file beside it.",
    fen: "6k1/5p1p/3B4/8/8/1R6/8/1K6 w - - 0 1",
    moves: "b3g3 g8h8 d6e5 f7f6 e5f6",
  },
  {
    id: "operaMate",
    name: "Opera mate",
    description: "A rook mates an uncastled king on the back rank, protected by a bishop.",
    fen: "4k3/3n1p2/8/6B1/8/1Q6/8/1K1R4 w - - 0 1",
    moves: "b3b8 d7b8 d1d8",
  },
  {
    id: "pillsburysMate",
    name: "Pillsbury's mate",
    description: "A rook gives mate while a bishop covers the squares in front of the king.",
    fen: "5k2/5p1p/8/6B1/8/8/8/4R1K1 w - - 0 1",
    moves: "g5h6 f8g8 e1e8",
  },
  {
    id: "smotheredMate",
    name: "Smothered mate",
    description: "A knight mates a king that is completely surrounded by its own pieces.",
    fen: "5rk1/5Npp/8/8/2Q5/8/8/6K1 w - - 0 1",
    moves: "f7h6 g8h8 c4g8 f8g8 h6f7",
  },
  {
    id: "swallowstailMate",
    name: "Swallow's tail mate",
    description:
      "A protected queen mates from directly in front of the king. The king's own pieces block the two squares diagonally behind it.",
    fen: "8/4b1p1/6k1/8/8/6N1/8/3Q2K1 w - - 0 1",
    moves: "d1h5 g6f6 h5f5",
  },
  {
    id: "triangleMate",
    name: "Triangle mate",
    description: "The queen and rook stand one square apart on a rank or file and form a triangle with the king.",
    fen: "8/6k1/8/5Q2/8/8/8/6KR w - - 0 1",
    moves: "h1h7 g7g8 f5f7",
  },
  {
    id: "vukovicMate",
    name: "Vuković mate",
    description:
      "A rook mates a king on the edge, protected by a third piece. The knight in front of the king covers the squares on both sides.",
    fen: "5k2/6R1/5K2/8/5N2/8/8/8 w - - 0 1",
    moves: "f4e6 f8e8 g7e7",
  },
];

export type PatternSort = "common" | "name";

/** Patterns by name, or by number of Lichess puzzles, most first. */
export function sortPatterns(counts: Readonly<Record<string, number>>, sort: PatternSort): MatePattern[] {
  const byName = [...MATE_PATTERNS].sort((a, b) => a.name.localeCompare(b.name));
  return sort === "name" ? byName : byName.sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));
}

/** A line to solve: a start position and the moves from it. The solver plays the last move. */
export interface MateLine {
  fen: string;
  moves: readonly string[];
}

export interface MatePuzzle extends MateLine {
  id: string;
  rating: number;
  /** Pattern ids. */
  patterns: readonly string[];
}

/** Reads data/mates/puzzles.tsv, which is sorted by rating. */
export function parsePuzzles(tsv: string): MatePuzzle[] {
  return tsv
    .trim()
    .split("\n")
    .slice(1)
    .map((row) => {
      const [id, rating, patterns, fen, moves] = row.split("\t");
      return { id, rating: Number(rating), patterns: patterns.split(" "), fen, moves: moves.split(" ") };
    });
}

/** The pattern's example with `attacker` giving mate. For Black, the ranks and piece colors are swapped. */
export function exampleLine(pattern: MatePattern, attacker: Color): MateLine {
  const moves = pattern.moves.split(" ");
  if (attacker === "white") return { fen: pattern.fen, moves };
  const board = pattern.fen
    .split(" ")[0]
    .split("/")
    .reverse()
    .join("/")
    .replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));
  return { fen: `${board} b - - 0 1`, moves: moves.map((m) => m.replace(/\d/g, (d) => String(9 - Number(d)))) };
}

export function positionAt(line: MateLine, ply: number): Position {
  const pos = Chess.fromSetup(parseFen(line.fen).unwrap()).unwrap();
  for (const uci of line.moves.slice(0, ply)) pos.play(parseUci(uci)!);
  return pos;
}

export interface SolveState {
  line: MateLine;
  solver: Color;
  /** Moves played. */
  ply: number;
  /** 0: no hint, 1: piece highlighted, 2: move shown. */
  hintLevel: 0 | 1 | 2;
  /** The last wrong move, until the next correct one or a hint. */
  wrong: string | undefined;
  /** The lowest grade so far. */
  grade: Grade;
  /** A mating move the solver found that differs from the line's last move. */
  otherMate: string | undefined;
}

export function startSolve(line: MateLine): SolveState {
  const first = positionAt(line, 0).turn;
  const solver = line.moves.length % 2 === 1 ? first : first === "white" ? "black" : "white";
  return { line, solver, ply: 0, hintLevel: 0, wrong: undefined, grade: "good", otherMate: undefined };
}

export function solveTurn(s: SolveState): "solver" | "opponent" | "done" {
  if (s.ply >= s.line.moves.length) return "done";
  return (s.line.moves.length - s.ply) % 2 === 1 ? "solver" : "opponent";
}

/** The moves on the board, with the solver's own mating move in place of the line's. */
export function playedMoves(s: SolveState): string[] {
  const moves = s.line.moves.slice(0, s.ply);
  return s.otherMate ? [...moves.slice(0, -1), s.otherMate] : moves;
}

export function solvePosition(s: SolveState): Position {
  return positionAt({ ...s.line, moves: playedMoves(s) }, s.ply);
}

/** Plays the line's next move: the opponent's reply, or the solver's move when it is shown. */
export function advance(s: SolveState): SolveState {
  if (solveTurn(s) === "done") return s;
  return { ...s, ply: s.ply + 1, hintLevel: 0, wrong: undefined };
}

/** The solver's move. The line's move is correct, and so is any move that gives mate. */
export function solverMove(s: SolveState, uci: string): SolveState {
  if (solveTurn(s) !== "solver") return s;
  const pos = solvePosition(s);
  if (uci === normalizeUci(pos, s.line.moves[s.ply])) return advance(s);
  pos.play(parseUci(uci)!);
  if (pos.isCheckmate()) {
    const line = { ...s.line, moves: s.line.moves.slice(0, s.ply + 1) };
    return { ...advance({ ...s, line }), otherMate: uci };
  }
  return { ...s, wrong: uci, grade: "again" };
}

/** First the piece to move, then the move. */
export function solveHint(s: SolveState): SolveState {
  if (solveTurn(s) !== "solver" || s.hintLevel === 2) return s;
  if (s.hintLevel === 1) return { ...s, hintLevel: 2, wrong: undefined, grade: "again" };
  return { ...s, hintLevel: 1, wrong: undefined, grade: s.grade === "again" ? "again" : "hard" };
}

export function solveSans(s: SolveState): string[] {
  const pos = positionAt(s.line, 0);
  return playedMoves(s).map((uci) => {
    const move = parseUci(uci)!;
    const san = makeSan(pos, move);
    pos.play(move);
    return san;
  });
}

/** Squares next to a mated king: those its own pieces block, and those the attacker covers. */
export function escapeSquares(pos: Position): { blocked: string[]; covered: string[] } {
  const king = pos.board.kingOf(pos.turn)!;
  const own = pos.board[pos.turn];
  const near = [...kingAttacks(king)];
  return {
    blocked: near.filter((sq) => own.has(sq)).map(makeSquare),
    covered: near.filter((sq) => !own.has(sq)).map(makeSquare),
  };
}

export const fenOf = (pos: Position) => makeFen(pos.toSetup());

/**
 * The next puzzle: the easiest one not attempted yet, or, when all are attempted, the easiest one
 * after `current`. `puzzles` is sorted by rating.
 */
export function nextPuzzle(
  puzzles: readonly MatePuzzle[],
  attempted: ReadonlySet<string>,
  current?: string,
): MatePuzzle | undefined {
  const fresh = puzzles.find((p) => p.id !== current && !attempted.has(p.id));
  if (fresh) return fresh;
  const i = puzzles.findIndex((p) => p.id === current);
  return puzzles[(i + 1) % puzzles.length];
}
