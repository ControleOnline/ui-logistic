import {useStore} from '@store';
import {resolveThemePalette} from '@controleonline/ui-layout/src/styles/branding';
import {colors as baseColors} from '@controleonline/ui-layout/src/styles/colors';

const usable = value => typeof value === 'string' && value.trim() !== '' && value.trim().toLowerCase() !== 'transparent';
const pick = (...values) => values.find(usable);

// Screen palette from the theme (company theme over the app one) with plain fallbacks for tokens a tenant leaves empty.
export const resolveScreenPalette = (themeColors = {}, base = {}) => {
  const raw = themeColors || {};
  const text = pick(base.text, raw.text, '#1f2933');
  const background = pick(base.background, raw.background, '#f5f7fa');
  const white = pick(base.white, raw.white, '#ffffff');
  return {
    text,
    background,
    textSecondary: pick(base.textSecondary, raw.textSecondary, '#52606d'),
    primary: pick(raw.primary, base.primary, raw.btnPrimary, '#1565c0'),
    onPrimary: pick(raw.onPrimary, base.onPrimary, raw.buttonText, white, '#ffffff'),
    surface: pick(raw.surface, raw.cardBackground, base.surface, white),
    border: pick(raw.inputBorder, raw.cardBorder, base.border, raw.border, '#cbd2d9'),
    success: pick(base.success, raw.success, '#2e7d32'),
    warning: pick(raw.warning, base.warning, '#b26a00'),
    error: pick(base.error, raw.error, '#c62828'),
    info: pick(base.info, raw.info, '#1565c0'),
    neutral: pick(base.textSecondary, raw.textSecondary, '#52606d'),
  };
};

export default function useFulfillmentPalette() {
  const {colors: themeColors} = useStore('theme')?.getters || {};
  const {currentCompany} = useStore('people')?.getters || {};
  // Not memoized: on web the theme colors are CSS variables that are read again on every render.
  const merged = {...themeColors, ...(currentCompany?.theme?.colors || {})};
  return resolveScreenPalette(merged, resolveThemePalette(merged, baseColors));
}
