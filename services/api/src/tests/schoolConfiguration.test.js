import { describe, expect, it } from "vitest";
import { normalizeSchoolPresentation, validateSchoolPresentation } from "../utils/schoolConfiguration.js";

describe("school presentation configuration", () => {
  it("provides backward-compatible defaults for existing tenants", () => {
    expect(normalizeSchoolPresentation()).toEqual({
      branding: {
        logoUrl: null, loginHeroUrl: null, campusPhotoUrls: [], primaryColor: "#4568f5", secondaryColor: null, accentColor: null,
        backgroundColor: null, surfaceColor: null, textColor: null, tagline: null,
      },
      login: {
        welcomeTitle: null, welcomeMessage: null, layout: "split",
        showSchoolLogo: true, showTagline: true,
      },
    });
  });

  it("accepts the documented bootstrap presentation", () => {
    expect(validateSchoolPresentation({
      branding: { primaryColor: "#2563EB", backgroundColor: "#F8FAFC", tagline: "Learning" },
      login: { welcomeTitle: "Welcome", layout: "split", showSchoolLogo: true },
    })).toBeNull();
  });

  it.each([
    [{ branding: { primaryColor: "blue" } }],
    [{ branding: { logoUrl: "http://example.test/logo.png" } }],
    [{ branding: { loginHeroUrl: "javascript:alert(1)" } }],
    [{ branding: { campusPhotoUrls: Array(13).fill("https://example.test/photo.jpg") } }],
    [{ branding: { unknown: true } }],
    [{ login: { layout: "full-screen" } }],
    [{ login: { showTagline: "yes" } }],
    [{ login: { welcomeMessage: "x".repeat(241) } }],
  ])("rejects invalid or unsupported presentation configuration", (input) => {
    expect(validateSchoolPresentation(input)).toEqual(expect.any(String));
  });
});
