import { requireOptionalNativeModule } from 'expo';

export type OcrLine = { text: string; x: number; y: number; w: number; h: number };
const native = requireOptionalNativeModule<{ recognize(uri: string, script: 'latin' | 'japanese'): Promise<OcrLine[]> }>('CardOcr');

export const isAvailable = native !== null;
export async function recognize(uri: string, script: 'latin' | 'japanese'): Promise<OcrLine[]> {
  if (!native) throw new Error('Card scanning needs the installed app. It does not run in Expo Go.');
  return native.recognize(uri, script);
}
