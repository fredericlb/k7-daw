// The asset browser's catalogue: one level per folder, and a search that looks at the folders
// too.
//
// Nesting is the whole point of this component. These folders arrive from the outside — a NAM
// pack is a folder per amp — and a flat list grinds the folder into the filename and puts 300
// entries in one alphabetical scroll.
//
// The paths are `assets/`-relative, which is what `listModuleAssets` returns: no library-kind
// prefix (`nam/…`), so filtering on one matches nothing at all — see the guitar case below.

import { describe, expect, it } from "vitest";
import {
  buildAssetTree,
  modelBadge,
  searchAssets,
  stepAsset,
} from "./AssetPicker";

const FILES = [
  "Marshall/JCM800/lead.nam",
  "Marshall/JCM800/clean.nam",
  "Marshall/plexi.nam",
  "Two-Rock/overdrive.nam",
  "flat.nam",
  "cab/v30.wav", // not a `.nam` — must never reach a widget bound to `nam`
  "big.onnx", // another file-valued param's material, in the same folder
];

describe("the asset tree", () => {
  it("nests one level per folder", () => {
    // Folders sort before files: a folder is a place to go and a file is the answer, and interleaving them buries the structure.
    const t = buildAssetTree(FILES, "nam");
    expect(t.map((n) => n.label)).toEqual(["Marshall", "Two-Rock", "flat"]);
    const marshall = t[0].children ?? [];
    expect(marshall.map((n) => n.label)).toEqual(["JCM800", "plexi"]);
    expect((marshall[0].children ?? []).map((n) => n.label)).toEqual([
      "clean",
      "lead",
    ]);
  });

  it("hands back the full assets-relative path, not the label", () => {
    // What the module stores is the path; the label is only what you read.
    const t = buildAssetTree(FILES, "nam");
    expect(t[0].children?.[0].children?.[0].entry).toBe(
      "Marshall/JCM800/clean.nam",
    );
  });

  it("offers only what the bound param can load", () => {
    // `nam` loads `.nam`. The wav and the onnx sit in the same assets/ and are not choices here.
    const json = JSON.stringify(buildAssetTree(FILES, "nam"));
    expect(json).not.toContain("v30");
    expect(json).not.toContain("big");
    expect(buildAssetTree(FILES, "onnx").map((n) => n.label)).toEqual(["big"]);
  });

  it("lists a real module's assets, which carry NO library prefix", () => {
    // A real amp folder as listModuleAssets returns it: filtering on a `nam/` prefix leaves the one module built to be picked from empty.
    const guitar = [
      "fender super reverb/Fender Super Reverb_ EQ Flat, Volume 3, sm57.nam",
      "roland jc 120b/Roland JC 120B Jazz Chorus_ Bright On, SM57.nam",
      "two rocks/DELUXE REVERB OXFORD - BIG.wav",
    ];
    const t = buildAssetTree(guitar, "nam");
    expect(t.map((n) => n.label)).toEqual([
      "fender super reverb",
      "roland jc 120b",
    ]);
    expect(t[0].children).toHaveLength(1);
  });

  it("searches the file name AND its folders", () => {
    // The folder is half of what anyone remembers about a profile.
    expect(searchAssets(FILES, "nam", "lead")[0]?.entry).toBe(
      "Marshall/JCM800/lead.nam",
    );
    expect(searchAssets(FILES, "nam", "jcm")[0]?.entry).toContain("JCM800");
    expect(searchAssets(FILES, "nam", "v30")).toEqual([]); // wrong extension
  });

  it("hints the folder, so same-named profiles stay apart", () => {
    expect(searchAssets(FILES, "nam", "clean")[0]?.hint).toBe(
      "Marshall/JCM800",
    );
  });

  it("has nothing to show for an empty query — the tree is for browsing", () => {
    expect(searchAssets(FILES, "nam", "   ")).toEqual([]);
  });
});

describe("the amp's flat list", () => {
  const LIB = [
    "@k7-core/two rocks/overdrive.nam",
    "@k7-core/fender super reverb/flat.nam",
    "@k7-core/jester brutal 4x12/08 Big Bubba.wav",
    "@k7-core/darwins cat 4x12/4x12-closed.wav",
    "own.nam",
  ];

  it("lists every model at one level, its folder as a prefix, no library", () => {
    expect(buildAssetTree(LIB, "model").map((n) => n.label)).toEqual([
      "fender super reverb/flat",
      "own",
      "two rocks/overdrive",
    ]);
  });

  it("lists the cabinets the same way, and keeps the full path as the entry", () => {
    const t = buildAssetTree(LIB, "ir");
    expect(t.map((n) => n.label)).toEqual([
      "darwins cat 4x12/4x12-closed",
      "jester brutal 4x12/08 Big Bubba",
    ]);
    expect(t.every((n) => !n.children)).toBe(true);
    expect(t[0].entry).toBe("@k7-core/darwins cat 4x12/4x12-closed.wav");
  });

  it("searches with the same labels", () => {
    expect(searchAssets(LIB, "ir", "bubba")[0]?.label).toBe(
      "jester brutal 4x12/08 Big Bubba",
    );
  });
});

describe("the model badge", () => {
  it("names the runtime a model file runs on, by its extension", () => {
    expect(modelBadge("Two-Rock/overdrive.nam")).toBe("NAM");
    expect(modelBadge("@k7-core/aida/Plexi.JSON")).toBe("AIDA");
    expect(modelBadge("cab/v30.wav")).toBeUndefined();
  });

  it("is on every model leaf, in the tree and in the search", () => {
    const files = ["amps/plexi.nam", "amps/plexi.json"];
    const leaves = buildAssetTree(files, "model");
    const badges = (nodes: { badge?: string }[]) =>
      nodes.map((n) => n.badge).sort();
    expect(badges(leaves)).toEqual(["AIDA", "NAM"]);
    expect(badges(searchAssets(files, "model", "plexi"))).toEqual([
      "AIDA",
      "NAM",
    ]);
  });

  it("stays off a param that is not a model", () => {
    // The tag says which amp runtime plays a file; any other file-valued param has none.
    expect(buildAssetTree(FILES, "onnx")[0].badge).toBeUndefined();
  });
});

describe("the arrows' step", () => {
  const LIB = [
    "@k7-core/two rocks/overdrive.nam",
    "@k7-core/fender super reverb/flat.nam",
    "own.nam",
  ];

  it("goes to the neighbour in the order the picker lists, and wraps", () => {
    // The flat list reads: fender super reverb/flat, own, two rocks/overdrive.
    const step = (cur: string, dir: -1 | 1) =>
      stepAsset(LIB, "model", cur, dir);
    expect(step("own.nam", 1)).toBe("@k7-core/two rocks/overdrive.nam");
    expect(step("own.nam", -1)).toBe("@k7-core/fender super reverb/flat.nam");
    expect(step("@k7-core/two rocks/overdrive.nam", 1)).toBe(
      "@k7-core/fender super reverb/flat.nam",
    );
  });

  it("follows a nested tree's order, folders first", () => {
    // Marshall/JCM800/clean, Marshall/JCM800/lead, Marshall/plexi, Two-Rock/overdrive, flat.
    expect(stepAsset(FILES, "nam", "Marshall/plexi.nam", 1)).toBe(
      "Two-Rock/overdrive.nam",
    );
    expect(stepAsset(FILES, "nam", "flat.nam", 1)).toBe(
      "Marshall/JCM800/clean.nam",
    );
  });

  it("lands on an end from nothing, and has nothing to give from an empty list", () => {
    expect(stepAsset(LIB, "model", "", 1)).toBe(
      "@k7-core/fender super reverb/flat.nam",
    );
    expect(stepAsset(LIB, "model", "", -1)).toBe(
      "@k7-core/two rocks/overdrive.nam",
    );
    expect(stepAsset([], "model", "", 1)).toBeUndefined();
  });
});
