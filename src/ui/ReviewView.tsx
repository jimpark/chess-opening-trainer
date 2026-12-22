import { useCallback, useEffect, useMemo, useState } from "react";
import type { OpeningBook } from "../core/book";
import { planReview } from "../core/review";
import { mateProgress, repertoireSummaries, type Db, type RepertoireSummary } from "../core/store";
import { matePuzzles } from "../mateData";
import { QuizView } from "./QuizView";
import type { Selection } from "./StudyView";
import { useRepertoire } from "./useRepertoire";

interface Props {
  book: OpeningBook;
  db: Db | undefined;
  onStudy: (s: Selection) => void;
  /** Opens a review of the due mating puzzles. */
  onReviewMates: () => void;
  /** False while another tab is shown. */
  active: boolean;
  /** Opens a position, as UCI moves from the start, in Explore. */
  onExplore: (ucis: string[], orientation: "white" | "black") => void;
}

/** Repertoires with due positions, and review sessions over them. */
export function ReviewView({ book, db, onStudy, onReviewMates, active, onExplore }: Props) {
  const [summaries, setSummaries] = useState<RepertoireSummary[] | undefined>();
  const [session, setSession] = useState<Selection | undefined>();

  /** Due times of the missed mating puzzles, earliest first. */
  const [mates, setMates] = useState<Date[]>([]);

  const load = useCallback(() => {
    if (!db) return;
    void repertoireSummaries(db).then(setSummaries);
    void Promise.all([mateProgress(db), matePuzzles()]).then(([progress, puzzles]) => {
      const ids = new Set(puzzles.map((p) => p.id));
      setMates([...progress.due].filter(([id]) => ids.has(id)).map(([, due]) => due));
    });
  }, [db]);
  // Reload when shown: quizzes in the Study tab add and reschedule cards.
  useEffect(() => {
    if (active) load();
  }, [active, load]);

  if (!db) return <p className="loading">Reviews need the database, which is not available.</p>;

  if (session) {
    return (
      <ReviewSession
        key={`${session.family}-${session.color}`}
        book={book}
        db={db}
        selection={session}
        onExplore={onExplore}
        onFinish={() => {
          setSession(undefined);
          load();
        }}
      />
    );
  }

  const studied = (summaries ?? []).filter((s) => s.cards > 0);
  const now = new Date();
  const matesDue = mates.filter((d) => d <= now).length;
  const nextMate = mates.find((d) => d > now);
  const totalDue = studied.reduce((n, s) => n + s.due, matesDue);

  return (
    <div className="picker">
      <div className="picker-head">
        <h1>Review</h1>
        <span className="muted">{totalDue === 0 ? "Nothing due" : `${totalDue} due`}</span>
      </div>
      {summaries && studied.length === 0 && mates.length === 0 && (
        <p className="muted">
          No positions learned yet. Quiz yourself on an opening in the Study tab; each position you answer is scheduled
          for review. Mating puzzles you miss in the Mates tab are scheduled too.
        </p>
      )}
      <ul className="families">
        {mates.length > 0 && (
          <li className="review-row">
            <span className="label">Mating patterns</span>
            <span className="muted count">
              {mates.length} missed{matesDue === 0 && nextMate ? ` · next ${formatWhen(nextMate)}` : ""}
            </span>
            {matesDue > 0 && (
              <button className="primary" onClick={onReviewMates}>
                Review {matesDue}
              </button>
            )}
          </li>
        )}
        {studied.map((s) => (
          <li key={s.id} className="review-row">
            <span className="label">
              {s.family} <span className="muted">as {s.color === "white" ? "White" : "Black"}</span>
            </span>
            <span className="muted count">
              {s.cards} learned{s.due === 0 && s.nextDue ? ` · next ${formatWhen(new Date(s.nextDue))}` : ""}
            </span>
            {s.due > 0 && (
              <button className="primary" onClick={() => setSession({ family: s.family, color: s.color })}>
                Review {s.due}
              </button>
            )}
            <button className="link" onClick={() => onStudy({ family: s.family, color: s.color })}>
              Study
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReviewSession(props: {
  book: OpeningBook;
  db: Db;
  selection: Selection;
  onFinish: () => void;
  onExplore: (ucis: string[], orientation: "white" | "black") => void;
}) {
  const { book, db, selection, onFinish, onExplore } = props;
  const rep = useRepertoire(book, db, selection.family, selection.color);
  // Plan once, when the cards have loaded; answers during the session change the cards.
  const [plan, setPlan] = useState<number[] | undefined>();
  useEffect(() => {
    if (rep.loaded && !plan) setPlan(planReview(rep.tree, rep.color, rep.cards, new Date()).map((n) => n.id));
  }, [rep.loaded, rep.tree, rep.color, rep.cards, plan]);
  const review = useMemo(() => (plan && plan.length > 0 ? { targets: plan, onFinish } : undefined), [plan, onFinish]);

  return (
    <div className="study">
      <div className="study-bar">
        <strong>Review: {selection.family}</strong>
        <span className="muted">as {selection.color === "white" ? "White" : "Black"}</span>
        <button className="link" onClick={onFinish}>
          End review
        </button>
      </div>
      {!plan ? (
        <p className="loading">Loading…</p>
      ) : review ? (
        <QuizView book={book} rep={rep} review={review} onExplore={onExplore} />
      ) : (
        <p className="loading">
          Nothing is due in this opening.{" "}
          <button className="link" onClick={onFinish}>
            Back
          </button>
        </p>
      )}
    </div>
  );
}

/** "in 5 min", "in 3 h", "in 2 days". */
function formatWhen(d: Date, now = new Date()): string {
  const min = Math.max(1, Math.round((d.getTime() - now.getTime()) / 60_000));
  if (min < 60) return `in ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `in ${h} h`;
  return `in ${Math.round(h / 24)} days`;
}
