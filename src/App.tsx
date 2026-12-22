import { useCallback, useEffect, useState, type ReactNode } from "react";
import { lichessBook } from "./bookData";
import { addImportedLines, linesFromPgn } from "./core/pgnImport";
import { imports, type Db } from "./core/store";
import { database } from "./platform/db";
import { findPosition } from "./core/explore";
import { ExploreView, type ExploreRequest } from "./ui/ExploreView";
import { SetupView, type SetupRequest } from "./ui/SetupView";
import { MatesView } from "./ui/MatesView";
import { ReviewView } from "./ui/ReviewView";
import { SkinsView } from "./ui/SkinsView";
import { StudyView, type Selection } from "./ui/StudyView";
import "./App.css";

const book = lichessBook();

type Tab = "study" | "mates" | "review" | "explore" | "setup" | "skins";

export default function App() {
  const [tab, setTab] = useState<Tab>("study");
  const [selection, setSelection] = useState<Selection | undefined>();
  const [db, setDb] = useState<Db | undefined>();
  const [dbReady, setDbReady] = useState(false);
  const [exploreRequest, setExploreRequest] = useState<ExploreRequest | undefined>();
  /** Opens a position, given as UCI moves from the start, in Explore with the engine on. */
  const openInExplore = useCallback((ucis: string[], orientation: "white" | "black") => {
    setExploreRequest((r) => ({ ucis, orientation, id: (r?.id ?? 0) + 1 }));
    setTab("explore");
  }, []);
  const [setupRequest, setSetupRequest] = useState<SetupRequest | undefined>();
  const openInSetup = useCallback((fen: string, orientation: "white" | "black") => {
    setSetupRequest((r) => ({ fen, orientation, id: (r?.id ?? 0) + 1 }));
    setTab("setup");
  }, []);
  /** Opens a set-up position in Explore. A book position opens as the moves of a book line that reaches it. */
  const analyzeSetup = useCallback((fen: string, orientation: "white" | "black") => {
    // Setup enables Analyze only for a legal position, which findPosition always reads.
    const hit = findPosition(book, fen)!;
    setExploreRequest((r) => ({
      startFen: hit.startFen,
      ucis: hit.ucis,
      orientation,
      id: (r?.id ?? 0) + 1,
    }));
    setTab("explore");
  }, []);
  /** Incremented when the Review tab asks for a review of the mating puzzles. */
  const [mateReview, setMateReview] = useState(0);
  /** Incremented when an import adds lines to the book, to rebuild views that read it. */
  const [bookVersion, setBookVersion] = useState(0);

  useEffect(() => {
    void (async () => {
      const d = await database();
      // Imported lines join the book before anything renders it.
      if (d) {
        for (const imp of await imports(d)) addImportedLines(book, imp.name, linesFromPgn(imp.pgn).lines);
      }
      setDb(d);
      setDbReady(true);
    })();
  }, []);

  if (!dbReady) return <p className="loading">Loading…</p>;

  const tabButton = (t: Tab, label: string) => (
    <button className={tab === t ? "on" : ""} onClick={() => setTab(t)} aria-current={tab === t ? "page" : undefined}>
      <TabIcon tab={t} />
      <span>{label}</span>
    </button>
  );

  return (
    <div className="app">
      <nav className="tabs">
        {tabButton("study", "Study")}
        {tabButton("mates", "Mates")}
        {tabButton("review", "Review")}
        {tabButton("explore", "Explore")}
        {tabButton("setup", "Setup")}
        {tabButton("skins", "Skins")}
        {!db && <span className="muted nav-note">Progress is not saved: no database</span>}
      </nav>
      <main key={bookVersion}>
        {/* Tabs stay mounted so switching away and back keeps each tab's position. */}
        <div className="tab-pane" hidden={tab !== "study"}>
          <StudyView
            active={tab === "study"}
            onExplore={openInExplore}
            book={book}
            db={db}
            selection={selection}
            onSelect={setSelection}
            onImported={(name, color) => {
              setBookVersion((v) => v + 1);
              setSelection({ family: name, color });
            }}
          />
        </div>
        <div className="tab-pane" hidden={tab !== "mates"}>
          <MatesView active={tab === "mates"} db={db} reviewRequest={mateReview} onAnalyze={analyzeSetup} />
        </div>
        <div className="tab-pane" hidden={tab !== "review"}>
          <ReviewView
            active={tab === "review"}
            onExplore={openInExplore}
            book={book}
            db={db}
            onStudy={(s) => {
              setSelection(s);
              setTab("study");
            }}
            onReviewMates={() => {
              setMateReview((n) => n + 1);
              setTab("mates");
            }}
          />
        </div>
        <div className="tab-pane" hidden={tab !== "explore"}>
          <ExploreView active={tab === "explore"} request={exploreRequest} book={book} db={db} onEdit={openInSetup} />
        </div>
        <div className="tab-pane" hidden={tab !== "setup"}>
          <SetupView active={tab === "setup"} request={setupRequest} onAnalyze={analyzeSetup} />
        </div>
        <div className="tab-pane" hidden={tab !== "skins"}>
          <SkinsView />
        </div>
      </main>
    </div>
  );
}

/** Tab bar icon, shown on phones and tablets (see App.css). */
function TabIcon({ tab }: { tab: Tab }) {
  const paths: Record<Tab, ReactNode> = {
    study: (
      <>
        <path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z" />
        <path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z" />
      </>
    ),
    mates: (
      <>
        <path d="M12 2.5v5M9.5 5h5" />
        <path d="M12 10c1-2.2 3-3 4.8-2.6 2.7.6 3.7 3.6 2.2 6.1L17 17H7l-2-3.5c-1.5-2.5-.5-5.5 2.2-6.1C9 7 11 7.8 12 10z" />
        <path d="M6.5 21h11" />
      </>
    ),
    review: (
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    explore: (
      <>
        <circle cx="12" cy="12" r="9.5" />
        <path d="m16 8-2.2 5.8L8 16l2.2-5.8z" />
      </>
    ),
    setup: (
      <>
        <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
        <path d="M3.5 9.2h17M3.5 14.8h17M9.2 3.5v17M14.8 3.5v17" />
      </>
    ),
    skins: (
      <>
        <path d="M12 3a9 9 0 0 0 0 18c1.5 0 2-1 2-2 0-1.5-.5-3 1.5-3H18a3 3 0 0 0 3-3c0-5.5-4-10-9-10z" />
        <path d="M7.5 12h.01M9.5 8h.01M14.5 8h.01" />
      </>
    ),
  };
  return (
    <svg
      className="tab-icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[tab]}
    </svg>
  );
}
