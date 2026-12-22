import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DrawShape } from "chessground/draw";
import type { Key } from "chessground/types";
import type { Grade } from "../core/quiz";
import {
  advance,
  escapeSquares,
  exampleLine,
  fenOf,
  MATE_PATTERNS,
  nextPuzzle,
  playedMoves,
  positionAt,
  solveHint,
  solvePosition,
  solverMove,
  solveSans,
  solveTurn,
  sortPatterns,
  startSolve,
  type MateLine,
  type MatePattern,
  type MatePuzzle,
  type PatternSort,
  type SolveState,
} from "../core/mates";
import { mateProgress, recordMate, type Db, type MateProgress } from "../core/store";
import { matePuzzles, patternCounts } from "../mateData";
import { Board } from "./Board";
import { arrow, circle, formatMoves } from "./common";

/** Delay before the app plays the opponent's move, so the user sees it happen. */
const OPPONENT_DELAY_MS = 600;

const NO_PROGRESS: MateProgress = { attempts: new Map(), due: new Map() };

type Screen =
  | { kind: "list" }
  | { kind: "pattern"; pattern: MatePattern }
  /** Puzzles of one pattern, or of all of them when `pattern` is undefined. */
  | { kind: "practice"; pattern: MatePattern | undefined }
  | { kind: "review"; puzzles: MatePuzzle[] };

interface Props {
  db: Db | undefined;
  /** False while another tab is shown. */
  active: boolean;
  /** Changes each time the Review tab asks for a review of the due puzzles. */
  reviewRequest: number;
  /** Opens a position in Explore with the engine on. */
  onAnalyze: (fen: string, orientation: "white" | "black") => void;
}

function duePuzzles(puzzles: readonly MatePuzzle[], progress: MateProgress): MatePuzzle[] {
  const now = Date.now();
  return puzzles.filter((p) => (progress.due.get(p.id)?.getTime() ?? Infinity) <= now);
}

/** Mating patterns: the list, a minimal example of each, and puzzles to practice them. */
export function MatesView({ db, active, reviewRequest, onAnalyze }: Props) {
  const [screen, setScreen] = useState<Screen>({ kind: "list" });
  const [puzzles, setPuzzles] = useState<MatePuzzle[] | undefined>();
  const [progress, setProgress] = useState(NO_PROGRESS);

  useEffect(() => {
    if (active) void matePuzzles().then(setPuzzles);
  }, [active]);
  useEffect(() => {
    if (active && db) void mateProgress(db).then(setProgress);
  }, [active, db, screen]);

  const record = useCallback(
    (puzzle: MatePuzzle, grade: Grade) => {
      // Update now, so the next puzzle is chosen without waiting for the database.
      setProgress((p) => ({ ...p, attempts: new Map(p.attempts).set(puzzle.id, grade === "good") }));
      if (db) void recordMate(db, puzzle.id, grade);
    },
    [db],
  );

  const due = useMemo(() => duePuzzles(puzzles ?? [], progress), [puzzles, progress]);

  const handled = useRef(0);
  useEffect(() => {
    if (!db || reviewRequest === handled.current) return;
    handled.current = reviewRequest;
    void Promise.all([matePuzzles(), mateProgress(db)]).then(([all, saved]) => {
      const list = duePuzzles(all, saved);
      if (list.length > 0) setScreen({ kind: "review", puzzles: list });
    });
  }, [db, reviewRequest]);

  if (!puzzles) return <p className="loading">Loading…</p>;
  const toList = () => setScreen({ kind: "list" });

  switch (screen.kind) {
    case "list":
      return (
        <PatternList
          puzzles={puzzles}
          progress={progress}
          due={due.length}
          onOpen={(pattern) => setScreen({ kind: "pattern", pattern })}
          onMixed={() => setScreen({ kind: "practice", pattern: undefined })}
          onReview={() => setScreen({ kind: "review", puzzles: due })}
        />
      );
    case "pattern":
      return (
        <PatternExample
          key={screen.pattern.id}
          pattern={screen.pattern}
          onPractice={() => setScreen({ kind: "practice", pattern: screen.pattern })}
          onBack={toList}
        />
      );
    case "practice":
      return (
        <Practice
          key={screen.pattern?.id ?? "mixed"}
          pattern={screen.pattern}
          puzzles={puzzles}
          attempts={progress.attempts}
          onRecord={record}
          onAnalyze={onAnalyze}
          onPattern={(pattern) => setScreen({ kind: "pattern", pattern })}
          onBack={toList}
        />
      );
    case "review":
      return (
        <Review
          key={screen.puzzles.map((p) => p.id).join()}
          puzzles={screen.puzzles}
          onRecord={record}
          onAnalyze={onAnalyze}
          onBack={toList}
        />
      );
  }
}

const SORT_KEY = "mates-sort";

function savedSort(): PatternSort {
  try {
    return localStorage.getItem(SORT_KEY) === "name" ? "name" : "common";
  } catch {
    return "common";
  }
}

function PatternList(props: {
  puzzles: readonly MatePuzzle[];
  progress: MateProgress;
  due: number;
  onOpen: (p: MatePattern) => void;
  onMixed: () => void;
  onReview: () => void;
}) {
  const { puzzles, progress, due, onOpen, onMixed, onReview } = props;
  const [sort, setSortState] = useState<PatternSort>(savedSort);
  const setSort = (s: PatternSort) => {
    setSortState(s);
    try {
      localStorage.setItem(SORT_KEY, s);
    } catch {
      // Storage is unavailable; the choice lasts until the app quits.
    }
  };
  const patterns = useMemo(() => sortPatterns(patternCounts, sort), [sort]);
  const counts = useMemo(() => {
    const out = new Map<string, { solved: number; total: number }>();
    for (const p of puzzles) {
      for (const id of p.patterns) {
        const c = out.get(id) ?? { solved: 0, total: 0 };
        c.total++;
        if (progress.attempts.get(p.id)) c.solved++;
        out.set(id, c);
      }
    }
    return out;
  }, [puzzles, progress]);

  return (
    <div className="picker">
      <div className="picker-head">
        <h1>Mating patterns</h1>
        <span className="mate-actions">
          {due > 0 && (
            <button className="primary" onClick={onReview}>
              Review {due}
            </button>
          )}
          <button className="secondary" onClick={onMixed} title="Puzzles of every pattern, without the pattern's name">
            Mixed practice
          </button>
        </span>
      </div>
      <div className="sort-bar">
        <span className="muted">Sort by</span>
        <div className="segmented">
          {(["common", "name"] as const).map((s) => (
            <button key={s} className={sort === s ? "on" : ""} aria-pressed={sort === s} onClick={() => setSort(s)}>
              {s === "common" ? "Most common" : "Name"}
            </button>
          ))}
        </div>
        <span className="muted note">Most common: puzzles with the pattern in the Lichess database</span>
      </div>
      <ul className="families mates">
        {patterns.map((p) => {
          const c = counts.get(p.id);
          return (
            <li key={p.id}>
              <button onClick={() => onOpen(p)}>
                <span className="label">
                  <strong>{p.name}</strong>
                  <span className="muted">{p.description}</span>
                </span>
                <span className="muted count">
                  <span title="Puzzles with this pattern in the Lichess database">
                    {(patternCounts[p.id] ?? 0).toLocaleString("en-US")} on Lichess
                  </span>
                  <span title="Puzzles solved without a mistake or hint">
                    {c?.solved ?? 0} / {c?.total ?? 0} solved
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const randomColor = () => (Math.random() < 0.5 ? "white" : "black");

/** The minimal example of a pattern, with a random attacking color each time it starts. */
function PatternExample(props: { pattern: MatePattern; onPractice: () => void; onBack: () => void }) {
  const { pattern, onPractice, onBack } = props;
  const [run, setRun] = useState(() => ({ id: 0, line: exampleLine(pattern, randomColor()) }));
  return (
    <Solver
      key={run.id}
      line={run.line}
      bar={<strong>{pattern.name}</strong>}
      backLabel="All patterns"
      onBack={onBack}
      canStep
      intro={
        <header className="title">
          <h1>{pattern.name}</h1>
          <p>{pattern.description}</p>
          <p className="muted">
            This is where the forced mate starts. Only the pieces that matter are on the board. Play the moves, or step
            through them.
          </p>
        </header>
      }
      footer={(s) => (
        <section className="notice">
          <button className={solveTurn(s) === "done" ? "primary" : ""} onClick={onPractice}>
            Practice with puzzles
          </button>
          {s.ply > 0 && (
            <button onClick={() => setRun((r) => ({ id: r.id + 1, line: exampleLine(pattern, randomColor()) }))}>
              Start again
            </button>
          )}
        </section>
      )}
    />
  );
}

function Practice(props: {
  pattern: MatePattern | undefined;
  puzzles: readonly MatePuzzle[];
  attempts: ReadonlyMap<string, boolean>;
  onRecord: (p: MatePuzzle, g: Grade) => void;
  onAnalyze: Props["onAnalyze"];
  onPattern: (p: MatePattern) => void;
  onBack: () => void;
}) {
  const { pattern, puzzles, attempts, onRecord, onAnalyze, onPattern, onBack } = props;
  const pick = (current?: string) => {
    const id = pattern?.id ?? MATE_PATTERNS[Math.floor(Math.random() * MATE_PATTERNS.length)].id;
    const pool = puzzles.filter((p) => p.patterns.includes(id));
    return nextPuzzle(pool, new Set(attempts.keys()), current)!;
  };
  const [run, setRun] = useState(() => ({ id: 0, puzzle: pick() }));
  return (
    <PuzzleSolver
      key={run.id}
      puzzle={run.puzzle}
      bar={<strong>{pattern ? `Practice: ${pattern.name}` : "Mixed practice"}</strong>}
      hidePattern={!pattern}
      onRecord={onRecord}
      onAnalyze={onAnalyze}
      onBack={onBack}
      footer={(done) => (
        <>
          <button
            className={done ? "primary" : ""}
            onClick={() => setRun((r) => ({ id: r.id + 1, puzzle: pick(r.puzzle.id) }))}
          >
            {done ? "Next puzzle" : "Skip"}
          </button>
          {pattern && <button onClick={() => onPattern(pattern)}>See the pattern</button>}
        </>
      )}
    />
  );
}

function Review(props: {
  puzzles: readonly MatePuzzle[];
  onRecord: (p: MatePuzzle, g: Grade) => void;
  onAnalyze: Props["onAnalyze"];
  onBack: () => void;
}) {
  const { puzzles, onRecord, onAnalyze, onBack } = props;
  const [i, setI] = useState(0);
  const last = i + 1 >= puzzles.length;
  return (
    <PuzzleSolver
      key={i}
      puzzle={puzzles[i]}
      bar={
        <>
          <strong>Review</strong>
          <span className="muted">
            Puzzle {i + 1} of {puzzles.length}
          </span>
        </>
      }
      hidePattern
      onRecord={onRecord}
      onAnalyze={onAnalyze}
      onBack={onBack}
      footer={(done) =>
        done && (
          <button className="primary" onClick={() => (last ? onBack() : setI(i + 1))}>
            {last ? "Finish review" : "Next puzzle"}
          </button>
        )
      }
    />
  );
}

function PuzzleSolver(props: {
  puzzle: MatePuzzle;
  bar: ReactNode;
  /** Shows the pattern names only once the puzzle is solved. */
  hidePattern: boolean;
  onRecord: (p: MatePuzzle, g: Grade) => void;
  onAnalyze: Props["onAnalyze"];
  onBack: () => void;
  footer: (done: boolean) => ReactNode;
}) {
  const { puzzle, bar, hidePattern, onRecord, onAnalyze, onBack, footer } = props;
  const names = MATE_PATTERNS.filter((p) => puzzle.patterns.includes(p.id)).map((p) => p.name);
  const recorded = useRef(false);
  const onState = useCallback(
    (s: SolveState) => {
      // Save a miss at once, so leaving the puzzle does not lose it. Save a success at the end.
      if (recorded.current || (s.grade !== "again" && solveTurn(s) !== "done")) return;
      recorded.current = true;
      onRecord(puzzle, s.grade);
    },
    [puzzle, onRecord],
  );
  return (
    <Solver
      line={puzzle}
      bar={bar}
      backLabel="All patterns"
      onBack={onBack}
      onState={onState}
      intro={null}
      footer={(s) => {
        const done = solveTurn(s) === "done";
        return (
          <>
            {done && hidePattern && <p>Pattern: {names.join(", ")}</p>}
            <section className="notice">
              {footer(done)}
              {done && (
                <button onClick={() => onAnalyze(fenOf(positionAt(puzzle, 1)), s.solver)}>
                  Explore this position with the engine
                </button>
              )}
            </section>
            <p className="muted puzzle-source">
              Lichess puzzle {puzzle.id}, rated {puzzle.rating}
            </p>
          </>
        );
      }}
    />
  );
}

/** A board on which the user plays one side of a line until mate. The app plays the other side. */
function Solver(props: {
  line: MateLine;
  bar: ReactNode;
  backLabel: string;
  onBack: () => void;
  /** Called with each new state. */
  onState?: (s: SolveState) => void;
  /** Adds a button that plays the user's next move. */
  canStep?: boolean;
  intro: ReactNode;
  footer: (s: SolveState) => ReactNode;
}) {
  const { line, bar, backLabel, onBack, onState, canStep, intro, footer } = props;
  const [s, setS] = useState(() => startSolve(line));
  const turn = solveTurn(s);
  const pos = useMemo(() => solvePosition(s), [s]);
  const sans = useMemo(() => solveSans(s), [s]);
  const blackFirst = useMemo(() => positionAt(line, 0).turn === "black", [line]);

  useEffect(() => onState?.(s), [s, onState]);
  useEffect(() => {
    if (turn !== "opponent") return;
    const timer = setTimeout(() => setS(advance), OPPONENT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [turn, s.ply]);

  const escapes = useMemo(() => (turn === "done" ? escapeSquares(pos) : undefined), [turn, pos]);
  const shapes = useMemo<DrawShape[]>(() => {
    if (escapes) {
      return [
        ...escapes.covered.map((sq) => ({ orig: sq as Key, brush: "red" })),
        ...escapes.blocked.map((sq) => ({ orig: sq as Key, brush: "yellow" })),
      ];
    }
    if (s.wrong) return [arrow(s.wrong, "red")];
    if (turn === "solver" && s.hintLevel === 1) return [circle(s.line.moves[s.ply], "green")];
    if (turn === "solver" && s.hintLevel === 2) return [arrow(s.line.moves[s.ply], "green")];
    return [];
  }, [escapes, s, turn]);

  const side = s.solver === "white" ? "White" : "Black";
  return (
    <div className="study">
      <div className="study-bar">
        {bar}
        <button className="link" onClick={onBack}>
          {backLabel}
        </button>
      </div>
      <div className="explore">
        <div className="board-column">
          <Board
            pos={pos}
            fen={fenOf(pos)}
            orientation={s.solver}
            lastMove={playedMoves(s).at(-1)}
            shapes={shapes}
            interactive={turn === "solver"}
            onMove={(uci) => setS((cur) => solverMove(cur, uci))}
          />
          <div className="controls">
            <button onClick={() => setS(solveHint)} disabled={turn !== "solver" || s.hintLevel === 2}>
              {s.hintLevel === 0 ? "Hint: which piece" : "Hint: show move"}
            </button>
            {canStep && (
              <button onClick={() => setS(advance)} disabled={turn !== "solver"}>
                Play next move
              </button>
            )}
          </div>
        </div>
        <aside className="panel">
          {intro}
          {turn === "done" ? (
            <p className="feedback good">Checkmate.</p>
          ) : s.wrong ? (
            <p className="feedback bad">Wrong. Try again.</p>
          ) : (
            <p className="feedback info">{side} forces mate. Find the moves.</p>
          )}
          {escapes && (
            <p className="mate-legend">
              {escapes.covered.length > 0 && (
                <>
                  <span className="covered" /> covered by {side}
                </>
              )}
              {escapes.blocked.length > 0 && (
                <>
                  <span className="blocked" /> blocked by the king's own pieces
                </>
              )}
            </p>
          )}
          {sans.length > 0 && (
            <section>
              <h2>Moves</h2>
              <p className="mate-moves">{formatMoves(sans, blackFirst ? 1 : 0)}</p>
            </section>
          )}
          {footer(s)}
        </aside>
      </div>
    </div>
  );
}
