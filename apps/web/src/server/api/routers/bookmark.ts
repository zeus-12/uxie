import { z } from "zod";

import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";
import { Prisma, type PrismaClient } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import {
  parseBookmarkId,
  parseBookmarkLabel,
  parseBookmarkLocation,
  createBookmarkInputSchema,
} from "@uxie/shared/lib/bookmark-input";
import type { Bookmark } from "@uxie/shared/schema";

const bookmarkColumns = {
  id: true,
  documentId: true,
  pageNumber: true,
  label: true,
  location: true,
  createdAt: true,
} satisfies Prisma.BookmarkSelect;

type BookmarkRow = Prisma.BookmarkGetPayload<{ select: typeof bookmarkColumns }>;

const toBookmark = (row: BookmarkRow): Bookmark => ({
  ...row,
  location: parseBookmarkLocation(row.location),
});

async function assertCanRead(
  prisma: PrismaClient,
  userId: string,
  documentId: string,
) {
  const document = await prisma.document.findFirst({
    where: {
      id: documentId,
      OR: [{ ownerId: userId }, { collaborators: { some: { userId } } }],
    },
    select: { id: true },
  });
  if (!document) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "This document isn't available to you.",
    });
  }
}

const isUniqueViolation = (cause: unknown) =>
  cause instanceof Prisma.PrismaClientKnownRequestError &&
  cause.code === "P2002";

export const bookmarkRouter = createTRPCRouter({
  list: protectedProcedure
    .input(z.object({ documentId: z.string() }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      await assertCanRead(ctx.prisma, userId, input.documentId);
      const rows = await ctx.prisma.bookmark.findMany({
        where: { userId, documentId: input.documentId },
        orderBy: { createdAt: "desc" },
        select: bookmarkColumns,
      });
      return rows.map(toBookmark);
    }),

  create: protectedProcedure
    .input(createBookmarkInputSchema)
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id;
      await assertCanRead(ctx.prisma, userId, input.documentId);
      const location = input.location ?? null;
      const wholePage = location === null ? input.pageNumber : null;
      try {
        return toBookmark(
          await ctx.prisma.bookmark.create({
            data: {
              userId,
              documentId: input.documentId,
              pageNumber: input.pageNumber,
              label: input.label ?? null,
              location:
                location === null
                  ? Prisma.DbNull
                  : (location as unknown as Prisma.InputJsonObject),
              wholePage,
            },
            select: bookmarkColumns,
          }),
        );
      } catch (cause) {
        if (wholePage === null || !isUniqueViolation(cause)) throw cause;
        return toBookmark(
          await ctx.prisma.bookmark.findUniqueOrThrow({
            where: {
              userId_documentId_wholePage: {
                userId,
                documentId: input.documentId,
                wholePage,
              },
            },
            select: bookmarkColumns,
          }),
        );
      }
    }),

  rename: protectedProcedure
    .input(
      z
        .object({ id: z.string(), label: z.string().nullable() })
        .transform(({ id, label }) => ({
          id: parseBookmarkId(id),
          label: parseBookmarkLabel(label),
        })),
    )
    .mutation(async ({ ctx, input }) => {
      const { count } = await ctx.prisma.bookmark.updateMany({
        where: { id: input.id, userId: ctx.session.user.id },
        data: { label: input.label },
      });
      if (count === 0) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Bookmark not found" });
      }
      return toBookmark(
        await ctx.prisma.bookmark.findUniqueOrThrow({
          where: { id: input.id },
          select: bookmarkColumns,
        }),
      );
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.prisma.bookmark.deleteMany({
        where: { id: input.id, userId: ctx.session.user.id },
      });
    }),
});
