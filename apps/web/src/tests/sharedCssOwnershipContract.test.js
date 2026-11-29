import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const source = (relativePath) => readFileSync(
  fileURLToPath(new URL(relativePath, import.meta.url)),
  "utf8",
);

describe("shared web CSS ownership contract", () => {
  const sharedUiEntry = source("../components/ui/ui.css");
  const sharedUiCss = source("../../../../packages/design-system/web/ui.css");
  const phase7Css = source("../components/Phase7Management.css");
  const platformAdminCss = source("../components/PlatformAdminWorkspace.css");

  it("keeps the web shared UI entry as a thin design-system import", () => {
    expect(sharedUiEntry.trim()).toBe('@import "@school-erp/design-system/web/ui.css";');
  });

  it("keeps design-system web primitives namespaced and free of global element selectors", () => {
    expect(sharedUiCss).toMatch(/\.se-button\s*\{/);
    expect(sharedUiCss).toMatch(/\.se-card\s*\{/);
    expect(sharedUiCss).toMatch(/\.se-field\s*\{/);
    expect(sharedUiCss).toMatch(/\.se-theme-switcher\s*\{/);
    expect(sharedUiCss).not.toMatch(/(^|[},]\s*)(?:html|body|:root|button|input|select|textarea|table|h[1-6])\s*(?:[,{])/m);
  });

  it("keeps Platform Administrator display typography on the canonical design token", () => {
    expect(platformAdminCss).not.toMatch(/["\x27]Plus Jakarta Sans["\x27]\s*,\s*sans-serif/);
    expect(platformAdminCss).toMatch(/var\(--se-font-display/);
  });

  it("keeps Platform Administrator workspace styles free of global element selectors", () => {
    expect(platformAdminCss).not.toMatch(/(^|[},]\s*)(?:html|body|button|input|select|textarea|table|h[1-6])\s*(?:[,{])/m);
    expect(platformAdminCss).toMatch(/\.platform-shell\s*\{/);
    expect(platformAdminCss).toMatch(/\.platform-overview/);
    expect(platformAdminCss).toMatch(/:root\[data-theme="dark"\] \.platform-school-table th/);
    expect(platformAdminCss).toMatch(/:root\[data-theme="dark"\] \.platform-school-table td/);
    expect(platformAdminCss).toMatch(/:root\[data-theme="dark"\] \.platform-audit-filters/);
    expect(platformAdminCss).toMatch(/\.platform-school-table thead th\s*\{[^}]*position:\s*sticky/s);
    expect(platformAdminCss).toMatch(/\.platform-school-table tbody tr:hover/);
    expect(platformAdminCss).toMatch(/\.platform-school-name-button:focus-visible/);
  });

  it("keeps Phase 7 management presentation scoped to its feature namespace", () => {
    const selectors = phase7Css
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("@") && !line.startsWith("/*") && line.includes("{"))
      .flatMap((line) => line.slice(0, line.indexOf("{")).split(",").map((selector) => selector.trim()));

    expect(selectors.length).toBeGreaterThan(0);
    for (const selector of selectors) {
      expect(selector, selector).toMatch(/^\.phase7-/);
    }
  });

  it("keeps school administration and principal shell navigation keyboard-accessible and scroll-safe", () => {
    const workspaceFoundation = source("../workspace-foundation.css");
    expect(workspaceFoundation).toMatch(/\.erp-shell \.navigation\s*\{[^}]*overscroll-behavior:\s*contain/s);
    expect(workspaceFoundation).toMatch(/\.erp-shell \.nav-link:focus-visible/);
    expect(workspaceFoundation).toMatch(/\.erp-shell \.topbar \.icon-button:focus-visible/);
    expect(workspaceFoundation).toMatch(/\.erp-shell \.nav-link-active::before/);
    expect(workspaceFoundation).toMatch(/\.erp-shell \.navigation \{[^}]*scrollbar-width:\s*thin/s);
    expect(workspaceFoundation).toMatch(/@media \(prefers-reduced-motion: reduce\)/);
  });


  it("keeps the hybrid school navigation styles scoped and responsive", () => {
    const workspaceFoundation = source("../workspace-foundation.css");
    expect(workspaceFoundation).toMatch(/\.navigation-search/);
    expect(workspaceFoundation).toMatch(/\.nav-group-toggle/);
    expect(workspaceFoundation).toMatch(/\.erp-shell-nav-collapsed/);
    expect(workspaceFoundation).toMatch(/\.erp-shell-school-admin-redesign > \.sidebar-principal/);
  });

});
