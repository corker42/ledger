import React from 'react';
export const Palette=React.createContext(null);
export const useApp=()=>React.useContext(Palette);
export const usePalette=()=>useApp().palette;
