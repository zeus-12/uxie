import { z } from "zod";

import { createTRPCRouter, protectedProcedure } from "@/server/api/trpc";
import { getArticleBlockText } from "@/server/article/extract";
import { CollaboratorRole, HighlightTypeEnum } from "@prisma/client";
import { TRPCError } from "@trpc/server";
import { HIGHLIGHT_COLORS } from "@uxie/shared/lib/highlight-colors";
import { MAX_SAVED_HIGHLIGHT_TEXT } from "@uxie/shared/lib/highlights";

const highlightColor = z.enum(HIGHLIGHT_COLORS);

export const highlightRouter = createTRPCRouter({
  addArticleText: protectedProcedure
    .input(
      z
        .object({
          documentId: z.string(),
          id: z.string(),
          snapshotId: z.string(),
          blockId: z.string().regex(/^block-\d+$/),
          startOffset: z.number().int().nonnegative(),
          endOffset: z.number().int().positive(),
          exactText: z.string().min(1).max(20_000),
          prefix: z.string().max(256),
          suffix: z.string().max(256),
          color: highlightColor,
        })
        .refine((value) => value.endOffset > value.startOffset, {
          message: "The highlight range is invalid.",
        }),
    )
    .mutation(async ({ ctx, input }) => {
      const document = await ctx.prisma.document.findFirst({
        where: {
          id: input.documentId,
          kind: "ARTICLE",
          OR: [
            { ownerId: ctx.session.user.id },
            {
              collaborators: {
                some: {
                  userId: ctx.session.user.id,
                  role: CollaboratorRole.EDITOR,
                },
              },
            },
          ],
        },
        select: {
          article: {
            select: {
              snapshots: {
                where: { id: input.snapshotId },
                select: { id: true, contentHtml: true },
                take: 1,
              },
            },
          },
        },
      });

      const snapshot = document?.article?.snapshots[0];
      if (!snapshot) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "You are not authorized to annotate this article.",
        });
      }

      const blockText = getArticleBlockText({
        contentHtml: snapshot.contentHtml,
        blockId: input.blockId,
      });
      const selectedText = blockText?.slice(input.startOffset, input.endOffset);
      if (!blockText || selectedText !== input.exactText) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "The selected text no longer matches this article.",
        });
      }

      await ctx.prisma.highlight.create({
        data: {
          id: input.id,
          type: HighlightTypeEnum.ARTICLE_TEXT,
          color: input.color,
          documentId: input.documentId,
          selectedText: input.exactText,
          articleAnchor: {
            create: {
              snapshotId: input.snapshotId,
              blockId: input.blockId,
              startOffset: input.startOffset,
              endOffset: input.endOffset,
              exactText: input.exactText,
              prefix: input.prefix,
              suffix: input.suffix,
            },
          },
        },
      });

      return true;
    }),

  add: protectedProcedure
    .input(
      z.object({
        documentId: z.string(),
        id: z.string(),
        boundingRect: z.object({
          x1: z.number(),
          y1: z.number(),
          x2: z.number(),
          y2: z.number(),
          width: z.number(),
          height: z.number(),
          pageNumber: z.number().optional(),
        }),
        rects: z.array(
          z.object({
            x1: z.number(),
            y1: z.number(),
            x2: z.number(),
            y2: z.number(),
            width: z.number(),
            height: z.number(),
            pageNumber: z.number().optional(),
          }),
        ),
        pageNumber: z.number(),
        type: z.nativeEnum(HighlightTypeEnum),
        color: highlightColor,
        selectedText: z.string().max(MAX_SAVED_HIGHLIGHT_TEXT).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const doc = await ctx.prisma.document.findUnique({
        where: {
          id: input.documentId,
          OR: [
            {
              ownerId: ctx.session.user.id,
            },
            {
              collaborators: {
                some: {
                  userId: ctx.session.user.id,
                  role: CollaboratorRole.EDITOR,
                },
              },
            },
          ],
        },
      });

      if (!doc) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "You are not authorized to edit this document",
        });
      }

      const pageNumber =
        typeof input.boundingRect.pageNumber === "number" &&
        !isNaN(input.boundingRect.pageNumber)
          ? { pageNumber: input.boundingRect.pageNumber }
          : {};

      await ctx.prisma.highlight.create({
        data: {
          id: input.id,
          boundingRectangle: {
            create: {
              x1: input.boundingRect.x1,
              y1: input.boundingRect.y1,
              x2: input.boundingRect.x2,
              y2: input.boundingRect.y2,
              width: input.boundingRect.width,
              height: input.boundingRect.height,
              ...pageNumber,
            },
          },
          type: input.type,
          color: input.color,
          selectedText: input.selectedText,
          ...pageNumber,
          rectangles: {
            createMany: {
              data: input.rects.map((rect) => ({
                x1: rect.x1,
                y1: rect.y1,
                x2: rect.x2,
                y2: rect.y2,
                width: rect.width,
                height: rect.height,
                ...(typeof rect.pageNumber === "number" &&
                !isNaN(rect.pageNumber)
                  ? { pageNumber: rect.pageNumber }
                  : {}),
              })),
            },
          },
          document: {
            connect: {
              id: input.documentId,
            },
          },
        },
      });

      return true;
    }),

  updateColor: protectedProcedure
    .input(
      z.object({
        documentId: z.string(),
        id: z.string(),
        color: highlightColor,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const doc = await ctx.prisma.document.findUnique({
        where: {
          id: input.documentId,
          OR: [
            { ownerId: ctx.session.user.id },
            {
              collaborators: {
                some: {
                  userId: ctx.session.user.id,
                  role: CollaboratorRole.EDITOR,
                },
              },
            },
          ],
        },
      });

      if (!doc) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "You are not authorized to edit this document",
        });
      }

      await ctx.prisma.highlight.update({
        where: { id: input.id, documentId: input.documentId },
        data: { color: input.color },
      });

      return true;
    }),

  delete: protectedProcedure
    .input(
      z.object({
        highlightId: z.string(),
        documentId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const doc = await ctx.prisma.document.findUnique({
        where: {
          id: input.documentId,
          OR: [
            {
              ownerId: ctx.session.user.id,
            },
            {
              collaborators: {
                some: {
                  userId: ctx.session.user.id,
                  role: CollaboratorRole.EDITOR,
                },
              },
            },
          ],
        },
      });

      if (!doc) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "You are not authorized to edit this document",
        });
      }

      await ctx.prisma.highlight.delete({
        where: {
          id: input.highlightId,
          documentId: input.documentId,
        },
      });

      return true;
    }),

  updateAreaHighlight: protectedProcedure
    .input(
      z.object({
        documentId: z.string(),
        id: z.string(),
        boundingRect: z.object({
          x1: z.number(),
          y1: z.number(),
          x2: z.number(),
          y2: z.number(),
          width: z.number(),
          height: z.number(),
          pageNumber: z.number().optional(),
        }),
        pageNumber: z.number().optional(),
        type: z.nativeEnum(HighlightTypeEnum),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const doc = await ctx.prisma.document.findUnique({
        where: {
          id: input.documentId,
          OR: [
            {
              ownerId: ctx.session.user.id,
            },
            {
              collaborators: {
                some: {
                  userId: ctx.session.user.id,
                  role: CollaboratorRole.EDITOR,
                },
              },
            },
          ],
        },
      });

      if (!doc) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "You are not authorized to edit this document",
        });
      }

      const pageNumber =
        typeof input.boundingRect.pageNumber === "number" &&
        !isNaN(input.boundingRect.pageNumber)
          ? { pageNumber: input.boundingRect.pageNumber }
          : {};

      await ctx.prisma.highlight.update({
        where: {
          id: input.id,
        },

        data: {
          id: input.id,
          boundingRectangle: {
            create: {
              x1: input.boundingRect.x1,
              y1: input.boundingRect.y1,
              x2: input.boundingRect.x2,
              y2: input.boundingRect.y2,
              width: input.boundingRect.width,
              height: input.boundingRect.height,
              ...pageNumber,
            },
          },
          type: input.type,
          ...pageNumber,
          document: {
            connect: {
              id: input.documentId,
            },
          },
        },
      });

      return true;
    }),
});
