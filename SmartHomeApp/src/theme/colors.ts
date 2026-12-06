// Mirrors the CSS variables in SmartHomeV4's smarthome-dashboard/src/app/globals.css
// (`:root` = dark, `[data-theme="light"]` = light) so the phone and the kitchen
// screen read as one system. Change them there and here together.

export type Colors = {
  bgBase: string;
  bgSurface: string;
  bgElevated: string;
  bgOverlay: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textMuted: string;
  accent: string;
  accentHover: string;
  accentGlow: string;
  borderSubtle: string;
  borderDefault: string;
  error: string;
  success: string;
  warning: string;
};

const status = {
  error: '#e02424',
  success: '#27ae60',
  warning: '#f39c12',
};

export const dark: Colors = {
  bgBase: '#0a0a0a',
  bgSurface: '#121212',
  bgElevated: '#1a1a1a',
  bgOverlay: 'rgba(0, 0, 0, 0.6)',
  textPrimary: '#ededed',
  textSecondary: 'rgba(237, 237, 237, 0.5)',
  textTertiary: 'rgba(237, 237, 237, 0.25)',
  textMuted: 'rgba(237, 237, 237, 0.15)',
  accent: '#5b8dee',
  accentHover: '#4a7ad6',
  accentGlow: 'rgba(91, 141, 238, 0.4)',
  borderSubtle: 'rgba(237, 237, 237, 0.08)',
  borderDefault: 'rgba(237, 237, 237, 0.15)',
  ...status,
};

export const light: Colors = {
  bgBase: '#f5f5f7',
  bgSurface: '#ffffff',
  bgElevated: '#f0f0f2',
  bgOverlay: 'rgba(0, 0, 0, 0.4)',
  textPrimary: '#1a1a1a',
  textSecondary: 'rgba(0, 0, 0, 0.733)',
  textTertiary: 'rgba(68, 57, 57, 0.781)',
  textMuted: 'rgba(26, 26, 26, 0.568)',
  accent: '#e02626',
  accentHover: '#c01e1e',
  accentGlow: 'rgba(224, 38, 38, 0.2)',
  borderSubtle: 'rgba(26, 26, 26, 0.08)',
  // The dashboard uses 0.08 here too, which is nearly invisible on a phone;
  // bumped slightly so card outlines still read.
  borderDefault: 'rgba(26, 26, 26, 0.14)',
  ...status,
};

export const fonts = {
  sans: 'Geist_400Regular',
  sansMedium: 'Geist_500Medium',
  sansSemiBold: 'Geist_600SemiBold',
  mono: 'GeistMono_400Regular',
  monoMedium: 'GeistMono_500Medium',
};

// Dashboard conventions: 10px card radius, 6px controls, 44px touch targets.
export const radius = { card: 10, control: 6, pill: 999 };
export const touch = 44;
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
