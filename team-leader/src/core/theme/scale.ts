/**
 * Non-color design scales. Mirrors the Figma variables `spacing/0…spacing/900`, `radius/*`
 * and the text styles. No other spacing, radius or font size may be used anywhere.
 */

/** spacing/0 … spacing/900 (px). */
export const space = {
  0: 0,
  25: 2,
  50: 4,
  75: 8,
  100: 12,
  200: 16,
  300: 24,
  400: 32,
  500: 40,
  600: 48,
  700: 64,
  800: 80,
  900: 96,
} as const;
export type SpaceStep = keyof typeof space;

/** radius/* (px). Nested shapes: inner = outer − gap when gap < 32 and result > 2. */
export const radius = {
  0: 0,
  2: 2,
  4: 4,
  6: 6,
  8: 8,
  12: 12,
  16: 16,
  24: 24,
  full: 9999,
} as const;

/** Fixed component and layout sizes from the Figma frames (px). */
export const size = {
  icon14: 14,
  icon16: 16,
  icon18: 18,
  icon20: 20,
  icon22: 22,
  bar3: 3,
  dot6: 6,
  dot8: 8,
  bar20: 20,
  toggleW: 36,
  toggleH: 20,
  waveform: 120,
  chart: 200,
  thumb: 120,
  tooltip: 240,
  menu: 220,
  table: 960,
  avatarSm: 32,
  avatarMd: 40,
  avatarLg: 56,
  control: 40,
  timeCol: 64,
  labelCol: 96,
  card: 280,
  inbox: 360,
  panel: 400,
  drawer: 480,
  search: 520,
  modal: 560,
  sidebar: 240,
  page: 1200,
} as const;
export type SizeName = keyof typeof size;

export const fontFamily = "'Readex Pro Variable', 'Readex Pro', system-ui, sans-serif";

export interface TextStyle {
  size: number;
  lineHeight: number;
  weight: 400 | 500 | 600 | 700;
}

/** Named text styles (Figma "Foundations"). Line heights are tall on purpose for Arabic. */
export const text = {
  heading1: { size: 60, lineHeight: 84, weight: 600 },
  heading2: { size: 48, lineHeight: 68, weight: 600 },
  heading3: { size: 36, lineHeight: 52, weight: 600 },
  heading4: { size: 30, lineHeight: 44, weight: 600 },
  heading5: { size: 24, lineHeight: 36, weight: 600 },
  heading6: { size: 20, lineHeight: 30, weight: 600 },
  title1: { size: 20, lineHeight: 30, weight: 500 },
  title2: { size: 18, lineHeight: 28, weight: 500 },
  title3: { size: 16, lineHeight: 24, weight: 500 },
  title4: { size: 14, lineHeight: 20, weight: 500 },
  title5: { size: 12, lineHeight: 18, weight: 500 },
  body1: { size: 16, lineHeight: 24, weight: 600 },
  body2: { size: 16, lineHeight: 24, weight: 500 },
  body3: { size: 16, lineHeight: 24, weight: 400 },
  body4: { size: 14, lineHeight: 20, weight: 600 },
  body5: { size: 14, lineHeight: 20, weight: 500 },
  body6: { size: 14, lineHeight: 20, weight: 400 },
  buttonLg: { size: 18, lineHeight: 28, weight: 600 },
  buttonMd: { size: 16, lineHeight: 24, weight: 600 },
  buttonSm: { size: 14, lineHeight: 20, weight: 600 },
  buttonXsm: { size: 12, lineHeight: 18, weight: 600 },
  caption1: { size: 14, lineHeight: 20, weight: 500 },
  caption2: { size: 14, lineHeight: 20, weight: 400 },
  caption3: { size: 12, lineHeight: 18, weight: 600 },
  caption4: { size: 12, lineHeight: 18, weight: 500 },
  caption5: { size: 12, lineHeight: 18, weight: 400 },
} as const satisfies Record<string, TextStyle>;
export type TextVariant = keyof typeof text;

/** Motion (section 6.1). */
export const motion = {
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  duration: {
    nav: 150,
    composer: 150,
    chip: 200,
    modal: 200,
    swap: 200,
    toast: 250,
    check: 250,
    card: 300,
    drawer: 300,
    score: 400,
    bell: 400,
    fill: 600,
  },
  toastAutoDismissMs: 6000,
} as const;
