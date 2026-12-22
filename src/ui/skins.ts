import type { Color, Role } from "chessops/types";

/** Piece images by path, such as "../skins/pieces/merida/wK.svg". Licenses: src/skins/LICENSES.txt. */
const images = import.meta.glob<string>("../skins/pieces/*/*.svg", { eager: true, query: "?url", import: "default" });

export const PIECE_SETS = [
  { id: "cburnett", name: "Cburnett", credit: "Colin M.L. Burnett, GPL-2.0-or-later" },
  { id: "merida", name: "Merida", credit: "Armando Hernandez Marroquin, GPL-2.0-or-later" },
  { id: "chessnut", name: "Chessnut", credit: "Alexis Luengas, Apache-2.0" },
  { id: "fantasy", name: "Fantasy", credit: "Maurizio Monge, MIT" },
  { id: "spatial", name: "Spatial", credit: "Maurizio Monge, MIT" },
  { id: "celtic", name: "Celtic", credit: "Maurizio Monge, MIT" },
  { id: "rhosgfx", name: "RhosGFX", credit: "RhosGFX, CC0-1.0" },
] as const;

export const BOARDS = [
  { id: "brown", name: "Brown", light: "#f0d9b5", dark: "#b58863" },
  { id: "blue", name: "Blue", light: "#dee3e6", dark: "#8ca2ad" },
  { id: "green", name: "Green", light: "#eeeed5", dark: "#7d945d" },
  { id: "purple", name: "Purple", light: "#e6dff0", dark: "#957ab0" },
  { id: "gray", name: "Gray", light: "#dcdcdc", dark: "#999999" },
  { id: "sand", name: "Sand", light: "#f3e6cd", dark: "#cda671" },
] as const;

export type PieceSetId = (typeof PIECE_SETS)[number]["id"];
export type BoardId = (typeof BOARDS)[number]["id"];

export interface Skin {
  pieces: PieceSetId;
  board: BoardId;
}

export const COLORS: Color[] = ["white", "black"];
export const ROLES: Role[] = ["king", "queen", "rook", "bishop", "knight", "pawn"];

export function pieceImage(set: PieceSetId, color: Color, role: Role): string {
  const letter = role === "knight" ? "N" : role[0].toUpperCase();
  return images[`../skins/pieces/${set}/${color[0]}${letter}.svg`];
}

/** An 8 by 8 board as a CSS image, with a light square at the top left. */
export function boardImage(id: BoardId): string {
  const { light, dark } = BOARDS.find((b) => b.id === id)!;
  let path = "";
  for (let y = 0; y < 8; y++) for (let x = 1 - (y % 2); x < 8; x += 2) path += `M${x} ${y}h1v1h-1z`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">` +
    `<path fill="${light}" d="M0 0h8v8H0z"/><path fill="${dark}" d="${path}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

/** Style rules that draw every chessground board, and the Setup palette, with a skin. */
export function skinCss(skin: Skin): string {
  const pieces = COLORS.flatMap((color) =>
    ROLES.map(
      (role) => `.cg-wrap piece.${role}.${color}{background-image:url("${pieceImage(skin.pieces, color, role)}")}`,
    ),
  );
  // "html" makes the rule more specific than the one in chessground.brown.css.
  return [`html cg-board{background-image:${boardImage(skin.board)}}`, ...pieces].join("\n");
}

/** Reads a saved skin. A missing or unknown part becomes the default. */
export function parseSkin(json: string | null): Skin {
  let saved: Partial<Record<keyof Skin, unknown>> | null = null;
  try {
    saved = JSON.parse(json ?? "null");
  } catch {
    // Not JSON; use the defaults.
  }
  return {
    pieces: PIECE_SETS.find((s) => s.id === saved?.pieces)?.id ?? "cburnett",
    board: BOARDS.find((b) => b.id === saved?.board)?.id ?? "brown",
  };
}

const SKIN_KEY = "skin";

export function savedSkin(): Skin {
  try {
    return parseSkin(localStorage.getItem(SKIN_KEY));
  } catch {
    // Storage can be unavailable; use the default.
    return parseSkin(null);
  }
}

export function saveSkin(skin: Skin) {
  try {
    localStorage.setItem(SKIN_KEY, JSON.stringify(skin));
  } catch {
    // Storage can be unavailable; the choice then lasts for this session.
  }
}

export function applySkin(skin: Skin) {
  let style = document.getElementById("skin");
  if (!style) {
    style = document.createElement("style");
    style.id = "skin";
    document.head.append(style);
  }
  style.textContent = skinCss(skin);
}
