import * as SecureStore from 'expo-secure-store';

/** The user's own JustTCG key. It is encrypted by the phone and is never in the database, a backup or an export. */
const NAME = 'justtcg.key';
export const readKey = () => SecureStore.getItemAsync(NAME).catch(() => null);
export const writeKey = (k: string) => SecureStore.setItemAsync(NAME, k);
export const dropKey = () => SecureStore.deleteItemAsync(NAME);
