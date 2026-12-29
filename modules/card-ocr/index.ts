import { requireNativeView, requireOptionalNativeModule } from 'expo';
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export type OcrLine = { text: string; x: number; y: number; w: number; h: number };
export type PictureHit = { id: string; d: number };
type Ev<T> = { nativeEvent: T };
export type CardCameraProps = ViewProps & {
  running: boolean; japanese: boolean; torch: boolean; /** "count:id" of the card that was just scanned, or empty. */ found: string; fingerprints: string | null;
  onScan: (e: Ev<{ hits: PictureHit[]; card: boolean; ms: number }>) => void;
  onText: (e: Ev<{ lines: OcrLine[]; card: boolean }>) => void;
  onReady?: () => void;
  onProblem: (e: Ev<{ message: string }>) => void;
};
export const isAvailable = requireOptionalNativeModule('CardOcr') !== null;
export const CardCamera: ComponentType<CardCameraProps> | null = isAvailable ? (requireNativeView('CardOcr') as ComponentType<CardCameraProps>) : null;
