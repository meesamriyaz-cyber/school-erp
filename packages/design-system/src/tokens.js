import tokenData from "../tokens.json" with { type: "json" };

const freezeDeep = (value) => {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return value;
  Object.freeze(value);
  Object.values(value).forEach(freezeDeep);
  return value;
};

export const designTokens = freezeDeep(tokenData);
export const colorThemes = Object.freeze({
  light: designTokens.themes.light,
  dark: designTokens.themes.dark,
});
export const getThemeColors = (theme = "light") => colorThemes[theme] || colorThemes.light;
export const colors = colorThemes.light;
export const spacing = designTokens.spacing;
export const radius = designTokens.radius;
export const typography = designTokens.typography;
export const motion = designTokens.motion;
export const elevation = designTokens.elevation;
