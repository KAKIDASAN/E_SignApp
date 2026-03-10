/**
 * logMiddleware.ts — tRPC middleware for automatic error + performance logging
 * Wraps every procedure call with timing and error capture
 */

import { logError, logPerformance } from "./logEngine.js";
import type { TrpcContext } from "./_core/context.js";

type MiddlewareOpts = {
  ctx: TrpcContext;
  path: string;
  type: string;
  next: () => Promise<unknown>;
};

export async function applyLoggerMiddleware({ ctx, path, type, next }: MiddlewareOpts) {
  const start = Date.now();
  try {
    const result = await next();
    const durationMs = Date.now() - start;

    // Log performance for all procedures
    await logPerformance({
      endpoint: `${type}:${path}`,
      method: type,
      durationMs,
      statusCode: 200,
      userId: ctx.user?.id,
    });

    return result;
  } catch (err: unknown) {
    const durationMs = Date.now() - start;
    const error = err instanceof Error ? err : new Error(String(err));

    await logError({
      module: path.split(".")[0] ?? "unknown",
      procedureName: path,
      errorMessage: error.message,
      stackTrace: error.stack,
      durationMs,
      userId: ctx.user?.id,
    });

    await logPerformance({
      endpoint: `${type}:${path}`,
      method: type,
      durationMs,
      statusCode: 500,
      userId: ctx.user?.id,
    });

    throw err;
  }
}
