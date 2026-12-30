import { isPhoneRoute, type Transport } from './wire.ts'

/** Phones connect to the TV; the TV tab runs the game itself. */
export const transport = (): Promise<Transport> =>
  isPhoneRoute() ? import('./phone.ts').then((m) => m.phone) : import('./tv.ts').then((m) => m.tv)
