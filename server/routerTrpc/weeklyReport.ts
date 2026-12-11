import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { weekRange, safeTz } from '../lib/weeklyReport';
import { generateWeeklyReport, getSettings, saveSettings } from '../lib/weeklyReportService';

const langSchema = z.enum(['zh', 'en']);

const settingsSchema = z.object({
  enabled: z.boolean(),
  weekday: z.number().int().min(1).max(7),
  hour: z.number().int().min(0).max(23),
  tz: z.string().max(64),
  lang: langSchema,
  notebookId: z.number().int().nullable(),
  lastWeekKey: z.string().nullable(),
});

export const weeklyReportRouter = router({
  getSettings: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/weekly-report/settings', summary: 'Get weekly report settings', protect: true, tags: ['WeeklyReport'] } })
    .input(z.void())
    .output(settingsSchema)
    .query(async ({ ctx }) => getSettings(Number(ctx.id))),

  updateSettings: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/weekly-report/settings', summary: 'Update weekly report settings', protect: true, tags: ['WeeklyReport'] } })
    .input(settingsSchema.omit({ lastWeekKey: true }).partial())
    .output(settingsSchema)
    .mutation(async ({ input, ctx }) => saveSettings(Number(ctx.id), input)),

  generate: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/weekly-report/generate', summary: 'Generate a weekly report note now', protect: true, tags: ['WeeklyReport'] } })
    .input(
      z.object({
        /** 0 = this week, -1 = last week … */
        weekOffset: z.number().int().min(-52).max(0).default(0),
        lang: langSchema.optional(),
        tz: z.string().max(64).optional(),
      }),
    )
    .output(z.object({ noteId: z.number().int().nullable(), empty: z.boolean(), weekKey: z.string(), label: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const settings = await getSettings(accountId);
      const tz = safeTz(input.tz ?? settings.tz);
      return generateWeeklyReport({
        accountId,
        range: weekRange(new Date(), tz, input.weekOffset),
        lang: input.lang ?? settings.lang,
        tz,
        notebookId: settings.notebookId,
      });
    }),
});
