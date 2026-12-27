import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';

/** Writes the file completely, then opens Android's share sheet so it can be saved anywhere. */
export async function shareText(name: string, text: string, mime: string) {
  if (!(await Sharing.isAvailableAsync())) throw new Error('This phone has no way to share files.');
  const f = new File(Paths.cache, name);
  if (f.exists) f.delete();
  f.create();
  await f.write(text);
  await Sharing.shareAsync(f.uri, { mimeType: mime, dialogTitle: name });
}
export async function pickText(): Promise<string | null> {
  // Android often mislabels .csv and .json files, so any file can be picked and the contents are checked instead
  const r = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
  if (r.canceled || !r.assets?.[0]) return null;
  if ((r.assets[0].size ?? 0) > 50_000_000) throw new Error('That file is too large to be a collection.');
  return new File(r.assets[0].uri).text();
}
