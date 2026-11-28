// How the desk answers its WIDTH: when both decks may face each other, how the key rows wrap, and that
// what is drawn always fits the column it was given, under a mouse or a finger.

import { describe, expect, it } from "vitest";
import {
  deskLayout,
  STEM_WIDTH,
  stemStripHeight,
  underWave,
  VINYL_MIN,
  WAVE_STACKED,
} from "./deskLayout";
import {
  CUE_SHAPES,
  centreWidth,
  deskMode,
  keyColumns,
  LOOP_SHAPES,
  STACK_UNDER,
  TOUCH,
  TWO_DECKS_MIN,
} from "./deskRoom";

const WIDTHS = [375, 768, 800, 1024, 1280, 1440, 1920];

describe("the desk's mode", () => {
  it("shows one deck at a time where two would overlap", () => {
    for (const w of [375, 768, 800]) expect(deskMode(w), `${w}`).toBe("tabs");
    for (const w of [1024, 1440]) expect(deskMode(w), `${w}`).toBe("duo");
    expect(deskMode(TWO_DECKS_MIN - 1)).toBe("tabs");
    expect(deskMode(TWO_DECKS_MIN)).toBe("duo");
  });

  it("draws the wide desk before anything is measured", () => {
    expect(deskMode(0)).toBe("duo");
  });
});

describe("a deck's rows", () => {
  it("keeps every key at 44 px for a finger at every width", () => {
    for (const w of WIDTHS) {
      const centre = centreWidth(w, deskMode(w));
      for (const [count, shapes] of [
        [8, CUE_SHAPES],
        [11, LOOP_SHAPES],
      ] as const) {
        const n = keyColumns(centre, shapes, TOUCH);
        expect(n).toBeLessThanOrEqual(count);
        expect((centre - (n - 1) * 4) / n, `at ${w}`).toBeGreaterThanOrEqual(
          TOUCH,
        );
      }
    }
  });

  it("puts the stems in one column where two would crowd the record out", () => {
    const narrow = deskLayout(600, true, false, {
      centre: 240,
      comfy: true,
      stacked: false,
    });
    expect(narrow.stemColumns).toBe(1);
    expect(narrow.vinyl).toBeLessThanOrEqual(240 - STEM_WIDTH[1] - 8);
    const wide = deskLayout(600, true, false, {
      centre: 600,
      comfy: true,
      stacked: false,
    });
    expect(wide.stemColumns).toBe(2);
  });

  it("never draws a record wider than the room beside the stems", () => {
    for (const w of WIDTHS) {
      const mode = deskMode(w);
      const centre = centreWidth(w, mode);
      const stacked = mode === "tabs" && w < STACK_UNDER;
      const l = deskLayout(900, true, true, { centre, comfy: true, stacked });
      const beside = stacked ? 0 : STEM_WIDTH[l.stemColumns] + 8;
      if (l.vinyl > 0) {
        expect(l.vinyl, `at ${w}`).toBeGreaterThanOrEqual(VINYL_MIN);
        expect(l.vinyl + beside, `at ${w}`).toBeLessThanOrEqual(centre);
      }
    }
  });

  it("keeps a stacked deck short, so its tempo and strip stay near", () => {
    const l = deskLayout(600, true, false, {
      centre: 337,
      comfy: true,
      stacked: true,
    });
    expect([l.vinyl, l.waveform]).toEqual([0, WAVE_STACKED]);
  });

  it("counts the wrapped rows under the waveform", () => {
    const l = deskLayout(900, false, false, {
      centre: 248,
      comfy: true,
      stacked: false,
    });
    // 4 cues abreast make two rows, 4 loop keys three.
    expect(underWave(l)).toBe(
      12 + (2 * 44 + 4) + 12 + (3 * 44 + 8) + (l.title ? 28 : 0),
    );
  });

  it("makes a finger's stem column taller than a mouse's grid", () => {
    const l = deskLayout(900, true, false, {
      centre: 240,
      comfy: true,
      stacked: false,
    });
    expect(stemStripHeight(l.strip, 1)).toBeGreaterThan(
      stemStripHeight(l.strip, 2),
    );
  });
});
