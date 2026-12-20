import { describe, expect, it } from "vitest";
import { extraBranches, type PickerModule } from "./ModulePicker";
import { chooserSections } from "./moduleChooserModel";

const MODULES: PickerModule[] = [
  {
    ref: "@k7-core/instruments/orchestra/strings",
    description: "A string section.",
    path: "_libraries/k7-core/modules/instruments/orchestra/strings/module.k7x",
    engines: [
      { name: "violins", description: "Violins." },
      { name: "cellos", path: "x/engines/cellos/module.k7x" },
    ],
  },
  { ref: "@k7-core/instruments/guitar", description: "A guitar." },
  { ref: "@k7-core/audio/reverb" },
];

describe("chooserSections", () => {
  it("titles each run of modules by the levels above it, and carries each row's words and engines", () => {
    const sections = chooserSections(MODULES, [], "", "matches");
    const labels = sections.map((s) => s.label);
    expect(labels).toContain("@k7-core / instruments / orchestra");
    expect(labels).toContain("@k7-core / instruments");
    const strings = sections
      .flatMap((s) => s.entries)
      .find((e) => e.pick.ref === "@k7-core/instruments/orchestra/strings");
    expect(strings?.label).toBe("strings");
    expect(strings?.description).toBe("A string section.");
    expect(strings?.engines.map((e) => e.name)).toEqual(["violins", "cellos"]);
    expect(strings?.path).toMatch(/strings\/module\.k7x$/);
  });

  it("lists the inputs and the new curve as sections of their own", () => {
    const sections = chooserSections([], extraBranches(), "", "matches");
    expect(
      sections.flatMap((s) => s.entries).some((e) => e.pick.newCurve),
    ).toBe(true);
  });

  it("finds a module by its name, and by one of its engines", () => {
    const byName = chooserSections(MODULES, [], "guitar", "matches");
    expect(byName).toHaveLength(1);
    expect(byName[0].label).toBe("matches");
    expect(byName[0].entries[0].pick.ref).toBe("@k7-core/instruments/guitar");
    const byEngine = chooserSections(MODULES, [], "cello", "matches");
    expect(byEngine[0].entries.map((e) => e.pick.ref)).toContain(
      "@k7-core/instruments/orchestra/strings",
    );
    expect(chooserSections(MODULES, [], "zzzz", "matches")).toEqual([]);
  });
});
