import type { Narration } from './narration';

export type Voice = 'suqing'|'linxi'|'luchuan';
export type ReadProps = { reading:Narration; voice?:Voice; compact?:boolean; fallback?:React.ReactElement };

// The local web preview and iOS do not ship Android's offline engine.
export function ReadAloud({fallback}:ReadProps) { return fallback??null; }
export function VoiceSettings() { return null; }
