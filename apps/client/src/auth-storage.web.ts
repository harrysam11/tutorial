const unavailable = async (): Promise<never> => {
  throw new Error("Native secure session storage is unavailable on web.");
};

/** Web uses the explicit localStorage adapter in supabase.ts instead. */
export const nativeAuthStorage = {
  getItem: unavailable,
  setItem: unavailable,
  removeItem: unavailable
};
