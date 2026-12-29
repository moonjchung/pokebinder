import type { ViewStyle } from 'react-native';

/** "Holo": near-black with a violet cast. The foil colours are kept for main buttons, selections and one thin line per page. */
export const C = {
  bg: '#0A0A10', solid: '#1B1927', panel: 'rgba(255,255,255,0.07)', raised: 'rgba(255,255,255,0.11)', line: 'rgba(255,255,255,0.17)',
  text: '#F3F2FA', dim: '#C6C4D6', accent: '#B9A4FF', onAccent: '#14101F', up: '#7DE6B8', down: '#FF9CA1', warn: '#F6C177',
};
export const FOIL = 'linear-gradient(100deg, #FF9ECF 0%, #B9A4FF 48%, #7FE3F5 100%)';
const SHEEN = 'linear-gradient(160deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.045) 45%, rgba(255,255,255,0.07) 100%)';

/** A see-through panel. What shows through is already soft (the page's light), so it needs no live blur.
 * No shadows on purpose: on Android an inner shadow is redrawn every frame, and a page has a dozen panels. */
export const glass: ViewStyle = { backgroundColor: 'rgba(18,16,30,0.46)', backgroundImage: SHEEN, borderWidth: 1, borderColor: 'rgba(255,255,255,0.19)' };
/** For things that float over cards. Laid over a live blur, and dark enough for its words to be read over a bright card. */
export const frost: ViewStyle = { ...glass, backgroundColor: 'rgba(16,14,27,0.36)' };
/** The same without live blur: for older phones, and over card pages, where blurring every frame made swiping slow. */
export const frostSolid: ViewStyle = { ...glass, backgroundColor: 'rgba(25,23,38,0.94)' };
/** A small button or chip on glass. */
export const pill: ViewStyle = { backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' };
