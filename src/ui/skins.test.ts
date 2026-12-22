import { describe, expect, it } from "vitest";
import { BOARDS, COLORS, PIECE_SETS, ROLES, parseSkin, pieceImage, skinCss } from "./skins";

describe("skins", () => {
  it("has twelve different images in every piece set", () => {
    for (const { id } of PIECE_SETS) {
      const urls = COLORS.flatMap((c) => ROLES.map((r) => pieceImage(id, c, r)));
      expect(urls.every(Boolean), id).toBe(true);
      expect(new Set(urls).size, id).toBe(12);
    }
  });

  it("writes one rule for the board and one per piece", () => {
    for (const { id } of BOARDS) expect(skinCss({ pieces: "merida", board: id }).split("\n")).toHaveLength(13);
  });

  it("reads a saved skin and replaces unknown parts with the default", () => {
    expect(parseSkin('{"pieces":"celtic","board":"blue"}')).toEqual({ pieces: "celtic", board: "blue" });
    expect(parseSkin('{"pieces":"gone","board":"blue"}')).toEqual({ pieces: "cburnett", board: "blue" });
    for (const bad of [null, "null", "{", "3"]) expect(parseSkin(bad)).toEqual({ pieces: "cburnett", board: "brown" });
  });
});
