/**
 * Core palette ("Terracotta & sand"). The only place raw color values live.
 * Semantic tokens (tokens.ts) reference these names; components never use them directly.
 */
export const palette = {
  sand0: '#FFFDF9',
  sand50: '#F6F1EA',
  sand100: '#EFE8DE',
  sand200: '#E4DACB',
  sand300: '#D6CABA',
  sand400: '#B3A593',
  sand500: '#8F8270',
  sand550: '#7A6E60',
  sand600: '#6E6254',
  sand700: '#5E5448',
  sand800: '#3D352C',
  ink: '#131209',
  night900: '#181818',
  night800: '#272727',
  night700: '#313131',

  terracotta50: '#FCF0EC',
  terracotta100: '#F9E3DC',
  terracotta200: '#EEB9A8',
  terracotta300: '#E6A089',
  terracotta350: '#E19177',
  terracotta400: '#DA7E61',
  terracotta600: '#C2410C',
  terracotta700: '#A33910',
  terracotta800: '#812F11',
  terracotta950: '#32170C',

  green50: '#EEF5EF',
  green300: '#8FBD98',
  green600: '#15803D',
  green700: '#1A6C34',
  green800: '#1B562A',
  green950: '#142212',

  amber50: '#FBF4EE',
  amber200: '#E1BA90',
  amber300: '#D6A269',
  amber600: '#C27A0A',
  amber700: '#805214',
  amber800: '#5E3D13',
  amber950: '#31210E',

  red50: '#FEEFED',
  red300: '#EC968B',
  red400: '#E07065',
  red600: '#C81E1E',
  red700: '#A81F1C',
  red950: '#34130D',

  indigo25: '#F7F8FE',
  indigo50: '#F0F1FD',
  indigo150: '#D1D3F9',
  indigo300: '#A1A3EF',
  indigo700: '#4D3EB2',
  indigo900: '#2E2964',
  indigo925: '#25214C',
  indigo950: '#1B1932',
  indigo975: '#13121E',

  rose50: '#FDEEF1',
  rose300: '#E693A7',
  rose700: '#A01B4E',
  rose950: '#321219',

  blue50: '#EEF1F6',
  blue300: '#92A6C2',
  blue700: '#2F4C74',
  blue950: '#151A22',

  scrimLight: 'rgba(19, 18, 9, 0.40)',
  scrimDark: 'rgba(0, 0, 0, 0.60)',
} as const;

export type PaletteName = keyof typeof palette;
