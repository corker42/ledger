import type { ImageSourcePropType } from 'react-native';
import art from './art.json';
import winter from './christmasIcons.json';
import { WORLDS } from './tokens';

type Illustration = keyof typeof art.icons[number];
const holiday: Record<Illustration, string> = winter;
export const village = require('../../assets/village.webp');
const bell = require('../../assets/bell.webp');

export function petImage(index: number): ImageSourcePropType {
  return WORLDS[index].id === 'christmas' ? bell : { uri: art.pets[index] };
}

export function illustration(index: number, key: Illustration): ImageSourcePropType {
  const icons = WORLDS[index].id === 'christmas' ? holiday : art.icons[index];
  return { uri: icons[key] };
}
