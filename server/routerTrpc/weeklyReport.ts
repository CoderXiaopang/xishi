import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { customRange, monthRange, weekRange, safeTz, parseReportKey, rangeFromKey, reportHeading, WEEKLY_REPORT_MARKER } from '../lib/weeklyReport';
import { prisma } from '../prisma';
import { countWords } from '@shared/lib/noteStats';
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
    .meta({ openapi: { method: 'POST', path: '/v1/weekly-report/generate', summary: 'Generate a weekly, monthly or custom-period report note now', protect: true, tags: ['WeeklyReport'] } })
    .input(
      z.object({
        /** week (default), month, or custom from/to dates */
        period: z.enum(['week', 'month', 'custom']).default('week'),
        /** 0 = this week/month, -1 = the previous one … */
        weekOffset: z.number().int().min(-52).max(0).default(0),
        /** custom period: inclusive dates YYYY-MM-DD */
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        /** regenerate exactly this period (a key from `list`); wins over period/offset/from/to */
        key: z.string().max(40).optional(),
        lang: langSchema.optional(),
        tz: z.string().max(64).optional(),
      }),
    )
    .output(z.object({ noteId: z.number().int().nullable(), empty: z.boolean(), weekKey: z.string(), label: z.string() }))
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const settings = await getSettings(accountId);
      const tz = safeTz(input.tz ?? settings.tz);
      let range;
      if (input.key) {
        try {
          range = rangeFromKey(input.key, tz);
        } catch (e: any) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: e.message });
        }
      } else if (input.period === 'custom') {
        if (!input.from || !input.to) throw new TRPCError({ code: 'BAD_REQUEST', message: 'from and to are required for a custom period' });
        try {
          range = customRange(input.from, input.to, tz);
        } catch (e: any) {
          throw new TRPCError({ code: 'BAD_REQUEST', message: e.message });
        }
      } else range = input.period === 'month' ? monthRange(new Date(), tz, input.weekOffset) : weekRange(new Date(), tz, input.weekOffset);
      return generateWeeklyReport({
        accountId,
        range,
        lang: input.lang ?? settings.lang,
        tz,
        notebookId: settings.notebookId,
      });
    }),

  list: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/weekly-report/list', summary: 'All generated reports (the report library)', protect: true, tags: ['WeeklyReport'] } })
    .input(z.void())
    .output(
      z.array(
        z.object({
          id: z.number().int(),
          key: z.string(),
          period: z.enum(['week', 'month', 'custom']),
          label: z.string(),
          title: z.string(),
          from: z.date(),
          wordCount: z.number().int(),
          isStarred: z.boolean(),
          createdAt: z.date(),
          updatedAt: z.date(),
        }),
      ),
    )
    .query(async ({ ctx }) => {
      const accountId = Number(ctx.id);
      const { tz } = await getSettings(accountId);
      const notes = await prisma.notes.findMany({
        where: { accountId, isRecycle: false, content: { contains: WEEKLY_REPORT_MARKER } },
        select: { id: true, title: true, content: true, isStarred: true, createdAt: true, updatedAt: true },
        orderBy: { createdAt: 'desc' },
        take: 1000,
      });
      const out = [];
      for (const n of notes) {
        const parsed = parseReportKey(n.content);
        if (!parsed) continue;
        let range;
        try {
          range = rangeFromKey(parsed.key, tz);
        } catch {
          continue;
        }
        out.push({
          id: n.id,
          key: parsed.key,
          period: parsed.period,
          label: range.label,
          title: n.title?.trim() || reportHeading(n.content) || range.label,
          from: range.from,
          wordCount: countWords(n.content),
          isStarred: n.isStarred ?? false,
          createdAt: n.createdAt,
          updatedAt: n.updatedAt,
        });
      }
      // newest period first, newest version first within a period
      return out.sort((a, b) => b.from.getTime() - a.from.getTime() || b.createdAt.getTime() - a.createdAt.getTime());
    }),
});
