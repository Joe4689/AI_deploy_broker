import { palette } from './palette.ts';

/**
 * Semantic color tokens, one typed object per mode. Keys mirror the Figma variable names of the
 * "Color System" collection: `Surface/Primary-Hover` -> `surface.primaryHover`.
 */
export type ThemeMode = 'light' | 'dark';

const p = palette;

export const tokens = {
  light: {
    surface: {
      primary: p.sand50,
      primaryHover: p.sand100,
      primarySelected: p.terracotta100,
      secondary: p.sand0,
      secondarySelected: p.terracotta50,
      secondarySubtle: p.sand100,
      tertiary: p.sand200,
      inverted: p.night900,
      info: p.terracotta600,
      infoSubtle: p.terracotta50,
      success: p.green600,
      successSubtle: p.green50,
      warning: p.amber600,
      warningSubtle: p.amber50,
      error: p.red600,
      errorSubtle: p.red50,
    },
    border: {
      primary: p.sand200,
      secondary: p.sand300,
      tertiary: p.sand400,
      actionPrimary: p.terracotta600,
      error: p.red600,
    },
    action: {
      primary: p.terracotta600,
      primaryHover: p.terracotta700,
      primaryClick: p.terracotta800,
      primaryDisabled: p.terracotta200,
      secondary: p.sand0,
      secondaryHover: p.sand100,
      error: p.red700,
      warning: p.amber600,
    },
    text: {
      primary: p.ink,
      secondary: p.sand700,
      tertiary: p.sand600,
      primaryDisabled: p.sand400,
      inverted: p.sand0,
      link: p.terracotta700,
      info: p.terracotta800,
      success: p.green800,
      warning: p.amber800,
      error: p.red700,
    },
    icon: {
      default: p.sand800,
      secondary: p.sand700,
      subtle: p.sand550,
      inverted: p.sand0,
      info: p.terracotta700,
      success: p.green700,
      warning: p.amber700,
      error: p.red700,
    },
    ai: {
      primary: p.indigo700,
      surface: p.indigo25,
      surfaceStrong: p.indigo50,
      border: p.indigo150,
      onPrimary: p.indigo25,
    },
    lead: {
      hot: p.rose700,
      hotSubtle: p.rose50,
      warm: p.amber700,
      warmSubtle: p.amber50,
      cold: p.blue700,
      coldSubtle: p.blue50,
    },
    chat: {
      bubbleIn: p.sand0,
      bubbleOut: p.terracotta50,
      textOut: p.ink,
    },
    overlay: {
      scrim: p.scrimLight,
    },
  },
  dark: {
    surface: {
      primary: p.night900,
      primaryHover: p.night800,
      primarySelected: p.sand800,
      secondary: p.night800,
      secondarySelected: p.sand800,
      secondarySubtle: p.night700,
      tertiary: p.sand700,
      inverted: p.sand0,
      info: p.terracotta400,
      infoSubtle: p.terracotta950,
      success: p.green300,
      successSubtle: p.green950,
      warning: p.amber300,
      warningSubtle: p.amber950,
      error: p.red400,
      errorSubtle: p.red950,
    },
    border: {
      primary: p.night700,
      secondary: p.night700,
      tertiary: p.sand700,
      actionPrimary: p.terracotta400,
      error: p.red400,
    },
    action: {
      primary: p.terracotta400,
      primaryHover: p.terracotta300,
      primaryClick: p.terracotta350,
      primaryDisabled: p.terracotta800,
      secondary: p.night800,
      secondaryHover: p.night700,
      error: p.red400,
      warning: p.amber300,
    },
    text: {
      primary: p.sand50,
      secondary: p.sand300,
      tertiary: p.sand400,
      primaryDisabled: p.sand800,
      inverted: p.ink,
      link: p.terracotta300,
      info: p.terracotta300,
      success: p.green300,
      warning: p.amber200,
      error: p.red300,
    },
    icon: {
      default: p.sand100,
      secondary: p.sand300,
      subtle: p.sand500,
      inverted: p.ink,
      info: p.terracotta300,
      success: p.green300,
      warning: p.amber200,
      error: p.red300,
    },
    ai: {
      primary: p.indigo300,
      surface: p.indigo950,
      surfaceStrong: p.indigo925,
      border: p.indigo900,
      onPrimary: p.indigo975,
    },
    lead: {
      hot: p.rose300,
      hotSubtle: p.rose950,
      warm: p.amber200,
      warmSubtle: p.amber950,
      cold: p.blue300,
      coldSubtle: p.blue950,
    },
    chat: {
      bubbleIn: p.night800,
      bubbleOut: p.terracotta950,
      textOut: p.sand50,
    },
    overlay: {
      scrim: p.scrimDark,
    },
  },
} as const;

type Widen<T> = { [G in keyof T]: { [K in keyof T[G]]: string } };
export type SemanticTokens = Widen<(typeof tokens)['light']>;
export type TokenGroup = keyof SemanticTokens;

// Both modes must define exactly the same keys.
const darkCheck: SemanticTokens = tokens.dark;
void darkCheck;
