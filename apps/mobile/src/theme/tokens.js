export const colors = Object.freeze({
  // Brand
  primary: '#4263EB',
  primaryStrong: '#304BC0',
  primarySoft: '#EDF1FF',
  primaryTint: '#F5F7FF',
  accent: '#D49A39',
  accentSoft: '#FFF5DF',
  violet: '#9869D5',
  violetSoft: '#F2EAFF',
  teal: '#159B91',
  tealSoft: '#E5F7F5',
  rose: '#D85C7A',
  roseSoft: '#FFF0F3',

  // Semantic statuses
  success: '#1EAA7C',
  successSoft: '#E6F8F1',
  successInk: '#18794E',
  danger: '#B54747',
  dangerSoft: '#FFF0EF',
  dangerInk: '#B42318',
  warning: '#D49A39',
  warningSoft: '#FFF5DF',
  warningInk: '#946313',
  info: '#3676D9',
  infoSoft: '#EAF2FF',
  infoInk: '#2858A5',

  // Surfaces and text
  background: '#F5F7FB',
  surface: '#FFFFFF',
  surfaceMuted: '#F7F8FC',
  surfaceRaised: '#FFFFFF',
  ink: '#202C42',
  inkSoft: '#34415A',
  muted: '#778196',
  mutedSoft: '#929CAF',
  border: '#E7EBF2',
  borderStrong: '#D6DDEA',
  focusRing: 'rgba(66, 99, 235, 0.28)',
});

export const spacing = Object.freeze({
  xs: 4,
  sm: 8,
  md: 12,
  lg: 20,
  xl: 28,
  xxl: 44,
});

export const radius = Object.freeze({
  xs: 6,
  sm: 8,
  md: 13,
  lg: 16,
  xl: 22,
  pill: 999,
});

export const typography = Object.freeze({
  xs: 11,
  sm: 13,
  md: 16,
  lg: 19,
  xl: 24,
  xxl: 30,
  display: 40,
  fontFamily: 'DM Sans',
  displayFontFamily: 'Plus Jakarta Sans',
});

export const elevation = Object.freeze({
  card: {
    shadowColor: '#1D3154',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  floating: {
    shadowColor: '#1D3154',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.1,
    shadowRadius: 28,
    elevation: 5,
  },
});

export const motion = Object.freeze({
  fast: 140,
  standard: 200,
  slow: 280,
});
