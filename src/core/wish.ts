import type { Wish } from './types';
/** Whether a wished-for card costs what the user wants to pay, or less. Never across currencies. */
export const reached = (w: Pick<Wish, 'target' | 'currency' | 'price' | 'priceCurrency'>) => w.target !== null && w.price !== null && w.priceCurrency === w.currency && w.price <= w.target;
