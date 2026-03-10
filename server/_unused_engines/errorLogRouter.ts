/**
 * Error Log tRPC Router
 * Provides admin-level access to the error_log table.
 */

import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc.js";
import {
  getErrors,
  getErrorStats,
  resolveError,
  deleteError,
  clearErrors,
  logInfo,
} from "../errorLogEngine.js";

export const errorLogRouter = router({
  // ── List errors with optional filters ──────────────────────────────────────
  list: protectedProcedure
    .input(
      z.object({
        severity: z.enum(["all", "info", "warn", "error", "critical"]).default("all"),
        source: z.string().optional(),
        resolved: z.boolean().optional(),
        limit: z.number().min(1).max(200).default(50),
        offset: z.number().min(0).default(0),
      })
    )
    .query(async ({ input }) => {
      return getErrors(input);
    }),

  // ── Aggregate stats (counts by severity, unresolved, last 24h) ─────────────
  stats: protectedProcedure.query(async () => {
    return getErrorStats();
  }),

  // ── Mark a single error as resolved ────────────────────────────────────────
  resolve: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await resolveError(input.id);
      return { success: true };
    }),

  // ── Delete a single error entry ─────────────────────────────────────────────
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input }) => {
      await deleteError(input.id);
      return { success: true };
    }),

  // ── Bulk clear with optional filters ───────────────────────────────────────
  clear: protectedProcedure
    .input(
      z.object({
        severity: z.enum(["info", "warn", "error", "critical"]).optional(),
        olderThanDays: z.number().min(1).optional(),
        resolvedOnly: z.boolean().optional(),
      })
    )
    .mutation(async ({ input, ctx }) => {
      const deleted = await clearErrors(input);
      await logInfo("errorLogRouter", `Bulk clear by ${ctx.user.email ?? ctx.user.name}: ${deleted} entries removed`, {
        filter: input,
        actor: ctx.user.email ?? ctx.user.name,
      });
      return { deleted };
    }),
});
