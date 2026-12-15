import { router, authProcedure, demoAuthMiddleware } from '@server/middleware';
import { z } from 'zod';
import { prisma } from '@server/prisma';

const shelfOut = z.object({ id: z.number().int(), name: z.string(), icon: z.string(), sortOrder: z.number().int() });
const nameSchema = z.string().trim().min(1).max(255);

/** Drawers: named groups of top-level notebooks in the sidebar. */
export const shelfRouter = router({
  list: authProcedure
    .meta({ openapi: { method: 'GET', path: '/v1/shelves/list', summary: 'List drawers', protect: true, tags: ['Shelf'] } })
    .input(z.void())
    .output(z.array(shelfOut))
    .query(async ({ ctx }) =>
      prisma.shelf.findMany({ where: { accountId: Number(ctx.id) }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true, name: true, icon: true, sortOrder: true } }),
    ),

  create: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/shelves/create', summary: 'Create a drawer', protect: true, tags: ['Shelf'] } })
    .input(z.object({ name: nameSchema, icon: z.string().max(255).default('') }))
    .output(shelfOut)
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const last = await prisma.shelf.findFirst({ where: { accountId }, orderBy: { sortOrder: 'desc' }, select: { sortOrder: true } });
      return prisma.shelf.create({
        data: { ...input, accountId, sortOrder: (last?.sortOrder ?? -1) + 1 },
        select: { id: true, name: true, icon: true, sortOrder: true },
      });
    }),

  update: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/shelves/update', summary: 'Rename or reorder a drawer', protect: true, tags: ['Shelf'] } })
    .input(z.object({ id: z.number().int(), name: nameSchema.optional(), icon: z.string().max(255).optional(), sortOrder: z.number().int().optional() }))
    .output(shelfOut)
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const { id, ...data } = input;
      const found = await prisma.shelf.findFirst({ where: { id, accountId }, select: { id: true } });
      if (!found) throw new Error('Drawer not found');
      return prisma.shelf.update({ where: { id }, data, select: { id: true, name: true, icon: true, sortOrder: true } });
    }),

  /** Delete a drawer. Its notebooks stay, back among the notebooks without a drawer. */
  delete: authProcedure
    .use(demoAuthMiddleware)
    .meta({ openapi: { method: 'POST', path: '/v1/shelves/delete', summary: 'Delete a drawer (keeps its notebooks)', protect: true, tags: ['Shelf'] } })
    .input(z.object({ id: z.number().int() }))
    .output(z.boolean())
    .mutation(async ({ input, ctx }) => {
      const accountId = Number(ctx.id);
      const found = await prisma.shelf.findFirst({ where: { id: input.id, accountId }, select: { id: true } });
      if (!found) throw new Error('Drawer not found');
      await prisma.notebook.updateMany({ where: { shelfId: input.id, accountId }, data: { shelfId: null } });
      await prisma.shelf.delete({ where: { id: input.id } });
      return true;
    }),
});
