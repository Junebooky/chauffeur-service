export function newBookingId(source?: Crypto): string
export function withBookingTimeout<T>(ms: number, task: (signal: AbortSignal) => Promise<T>): Promise<T>
export function seoulIsoDate(date?: Date): string
