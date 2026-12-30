import React, { createContext, useContext } from 'react';

export type UiStyle = 'analog' | 'flat';

export const UI_STYLE_STORAGE_KEY = 'umc1820_ui_style';

export function loadInitialUiStyle(): UiStyle {
  try {
    const saved = window.localStorage.getItem(UI_STYLE_STORAGE_KEY);
    if (saved === 'flat' || saved === 'analog') return saved;
  } catch {
    // ignore storage errors in restricted environments
  }
  return 'analog';
}

interface UiStyleContextValue {
  uiStyle: UiStyle;
  setUiStyle: (style: UiStyle) => void;
}

export const UiStyleContext = createContext<UiStyleContextValue>({
  uiStyle: 'analog',
  setUiStyle: () => {},
});

export function useUiStyle(): UiStyle {
  return useContext(UiStyleContext).uiStyle;
}
