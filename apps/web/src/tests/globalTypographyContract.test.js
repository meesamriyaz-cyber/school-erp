import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = (relativePath) => readFileSync(
  fileURLToPath(new URL(relativePath, import.meta.url)),
  "utf8",
);

describe("web global typography contract", () => {
  const entryCss = source("../index.css");
  const appCss = source("../App.css");
  const foundationCss = source("../workspace-foundation.css");
  const appModule = source("../App.jsx");
  const designTokens = source("../../../../packages/design-system/tokens.css");

  it("loads shared design tokens before application and workspace styles", () => {
    const orderedImports = [
      'import "./theme/tokens.css";',
      'import "./App.css";',
      'import "./components/ui/ui.css";',
      'import "./components/Phase7Management.css";',
      'import "./workspace-foundation.css";',
    ];

    let previousIndex = -1;
    for (const statement of orderedImports) {
      const currentIndex = appModule.indexOf(statement);
      expect(currentIndex, statement).toBeGreaterThan(previousIndex);
      previousIndex = currentIndex;
    }
  });

  it("keeps canonical sans and display font families in the generated token package", () => {
    expect(designTokens).toContain('--se-font-sans: "Manrope", "Segoe UI", sans-serif;');
    expect(designTokens).toContain('--se-font-display: "Plus Jakarta Sans", "Segoe UI", sans-serif;');
    expect(entryCss).toContain("font-family: var(--se-font-sans");
    expect(entryCss).toContain("font-family: var(--se-font-display");
    expect(foundationCss).toContain("font-family: var(--se-font-sans");
    expect(foundationCss).toContain("font-family: var(--se-font-display");
    expect(foundationCss).not.toMatch(/font(?:-family)?\s*:[^;]*"Plus Jakarta Sans",\s*sans-serif/);
  });

  it("preserves the current root and body typography baselines explicitly", () => {
    expect(entryCss).toMatch(/:root\s*\{[^}]*font-size:\s*15px;/s);
    expect(entryCss).toMatch(/:root\s*\{[^}]*line-height:\s*1\.55;/s);
    expect(foundationCss).toMatch(/body\s*\{[^}]*font-size:\s*14px;/s);
    expect(foundationCss).toMatch(/body\s*\{[^}]*font-weight:\s*500;/s);
    expect(foundationCss).toMatch(/body\s*\{[^}]*letter-spacing:\s*-\.012em;/s);
  });

  it("retains baseline control inheritance and does not silently drop shared focus styles", () => {
    expect(entryCss).toMatch(/body,\s*button,\s*input,\s*select,\s*textarea\s*\{[^}]*font-family:\s*var\(--se-font-sans/s);
    expect(appCss).toMatch(/button,\s*input,\s*select,\s*textarea\s*\{[^}]*font:\s*inherit;/s);
    expect(entryCss).toContain("button:focus-visible");
    expect(entryCss).toContain("input:focus-visible");
    expect(entryCss).toContain("textarea:focus-visible");
  });
});
