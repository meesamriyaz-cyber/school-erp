const lightColors = {
  primary: '#4568F5', primaryStrong: '#304BC0', primarySoft: '#EAF0FF', primaryTint: '#F4F6FF',
  accent: '#F3B544', accentSoft: '#FFF5DF', violet: '#8957E8', violetSoft: '#F1EAFF',
  teal: '#16B8A6', tealSoft: '#E3F8F5', rose: '#F27678', roseSoft: '#FFF0F1',
  indigo: '#302C72', indigoSoft: '#EEEDFF',
  success: '#16A879', successSoft: '#E3F8EF', successInk: '#11734F',
  danger: '#DF5362', dangerSoft: '#FFF0F1', dangerInk: '#B42335',
  warning: '#E6A12B', warningSoft: '#FFF6E4', warningInk: '#8A5B0A',
  info: '#367DE2', infoSoft: '#EAF3FF', infoInk: '#2858A5',
  background: '#F4F6FC', surface: '#FFFFFF', surfaceMuted: '#F7F8FD', surfaceRaised: '#FFFFFF', white: '#FFFFFF',
  ink: '#202744', inkSoft: '#414C6A', muted: '#78829D', mutedSoft: '#9BA4B8',
  border: '#E7EAF3', borderStrong: '#D7DCED', focusRing: 'rgba(69,104,245,0.28)',
};

const darkColors = {
  primary: '#8296FF', primaryStrong: '#A5B3FF', primarySoft: '#252E55', primaryTint: '#1C2442',
  accent: '#F5C76B', accentSoft: '#3B3020', violet: '#B18AFF', violetSoft: '#302447',
  teal: '#4BD8C6', tealSoft: '#193B3A', rose: '#FF9298', roseSoft: '#40272F',
  indigo: '#B5B2FF', indigoSoft: '#292846',
  success: '#42D6A0', successSoft: '#193C32', successInk: '#72E3B7',
  danger: '#FF7885', dangerSoft: '#44252D', dangerInk: '#FF9BA4',
  warning: '#F4C36B', warningSoft: '#40341F', warningInk: '#F5D18A',
  info: '#80B5FF', infoSoft: '#1E3552', infoInk: '#A6CBFF',
  background: '#111629', surface: '#191F35', surfaceMuted: '#202741', surfaceRaised: '#242C46', white: '#FFFFFF',
  ink: '#F1F3FF', inkSoft: '#D0D6EC', muted: '#A0AAC5', mutedSoft: '#7F8AA8',
  border: '#303A57', borderStrong: '#465273', focusRing: 'rgba(130,150,255,0.38)',
};

export const colorThemes = Object.freeze({ light: Object.freeze(lightColors), dark: Object.freeze(darkColors) });
export const getThemeColors = (theme = 'light') => colorThemes[theme] || colorThemes.light;

/* Backward-compatible light palette; migrate screens to useTheme().colors incrementally. */
export const colors = Object.freeze(lightColors);

export const spacing = Object.freeze({ xs: 4, sm: 8, md: 12, lg: 20, xl: 28, xxl: 44 });
export const radius = Object.freeze({ xs: 6, sm: 9, md: 13, lg: 18, xl: 24, xxl: 30, pill: 999 });
export const typography = Object.freeze({
  xs: 11, sm: 13, md: 16, lg: 19, xl: 24, xxl: 30, display: 40,
  fontFamily: 'DM Sans', displayFontFamily: 'Plus Jakarta Sans',
});
export const elevation = Object.freeze({
  card: { shadowColor: '#202744', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.055, shadowRadius: 16, elevation: 2 },
  floating: { shadowColor: '#202744', shadowOffset: { width: 0, height: 16 }, shadowOpacity: 0.13, shadowRadius: 36, elevation: 5 },
});
export const motion = Object.freeze({ instant: 100, fast: 140, standard: 200, slow: 280 });
