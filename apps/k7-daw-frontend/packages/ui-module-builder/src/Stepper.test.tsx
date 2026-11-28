// The grid's two steppers: each button is named, and the host's words reach them.

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BuilderLabelsProvider, ENGLISH } from "./labels";
import { Stepper } from "./Stepper";

const stepper = (label: string) => (
  <Stepper label={label} value={4} min={1} onChange={() => {}} />
);

describe("Stepper", () => {
  it("names both buttons after what they count", () => {
    const html = renderToStaticMarkup(stepper("Columns"));
    expect(html).toContain('aria-label="Fewer: Columns"');
    expect(html).toContain('aria-label="More: Columns"');
  });

  it("says them in the host's words", () => {
    const html = renderToStaticMarkup(
      <BuilderLabelsProvider value={{ ...ENGLISH, more: (l) => `Plus : ${l}` }}>
        {stepper("Colonnes")}
      </BuilderLabelsProvider>,
    );
    expect(html).toContain('aria-label="Plus : Colonnes"');
  });
});
