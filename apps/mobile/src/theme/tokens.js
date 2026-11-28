export const colors = Object.freeze({
  primary: '#4263EB',
  primaryStrong: '#304BC0',
  primarySoft: '#EDF1FF',
  accent: '#D49A39',
  violet: '#9869D5',
  background: '#F5F7FB',
  surface: '#FFFFFF',
  ink: '#202C42',
  muted: '#778196',
  border: '#E7EBF2',
  white: '#FFFFFF',
  success: '#1EAA7C',
  danger: '#B54747',
  warning: '#D49A39',
  surfaceMuted: '#F7F8FC',
  inkSoft: '#34415A',
  mutedSoft: '#929CAF',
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
  sm: 8,
  md: 13,
  lg: 16,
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
