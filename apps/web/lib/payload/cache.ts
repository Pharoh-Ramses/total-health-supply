import { unstable_cache } from "next/cache";

type AsyncFn<TArgs extends unknown[], TResult> = (...args: TArgs) => Promise<TResult>;

function isMissingIncrementalCacheError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.includes("incrementalCache missing")
  );
}

export function cachePayloadQuery<TArgs extends unknown[], TResult>(
  fn: AsyncFn<TArgs, TResult>,
  keyParts: string[],
  options: Parameters<typeof unstable_cache>[2],
): AsyncFn<TArgs, TResult> {
  const cached = unstable_cache(fn, keyParts, options) as AsyncFn<TArgs, TResult>;

  return async (...args) => {
    try {
      return await cached(...args);
    } catch (error) {
      if (isMissingIncrementalCacheError(error)) {
        return fn(...args);
      }

      throw error;
    }
  };
}
