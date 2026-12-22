import { useState } from "react";
import {
  applySkin,
  BOARDS,
  boardImage,
  COLORS,
  PIECE_SETS,
  pieceImage,
  ROLES,
  savedSkin,
  saveSkin,
  type Skin,
} from "./skins";

/** Chooses the piece set and board colors that every board uses. */
export function SkinsView() {
  const [skin, setSkin] = useState<Skin>(savedSkin);
  const choose = (change: Partial<Skin>) => {
    const next = { ...skin, ...change };
    setSkin(next);
    applySkin(next);
    saveSkin(next);
  };
  const background = boardImage(skin.board);

  return (
    <div className="skins">
      <section>
        <h2>Pieces</h2>
        <div className="skin-options">
          {PIECE_SETS.map((set) => (
            <button
              key={set.id}
              className={skin.pieces === set.id ? "on" : ""}
              aria-pressed={skin.pieces === set.id}
              onClick={() => choose({ pieces: set.id })}
            >
              <span className="skin-pieces" style={{ backgroundImage: background }}>
                {COLORS.map((color) =>
                  ROLES.map((role) => (
                    <img key={color + role} src={pieceImage(set.id, color, role)} alt="" draggable={false} />
                  )),
                )}
              </span>
              <span className="skin-name">{set.name}</span>
              <span className="muted skin-credit">{set.credit}</span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h2>Board</h2>
        <div className="skin-options boards">
          {BOARDS.map((b) => (
            <button
              key={b.id}
              className={skin.board === b.id ? "on" : ""}
              aria-pressed={skin.board === b.id}
              onClick={() => choose({ board: b.id })}
            >
              <span className="skin-board" style={{ backgroundImage: boardImage(b.id) }} />
              <span className="skin-name">{b.name}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
