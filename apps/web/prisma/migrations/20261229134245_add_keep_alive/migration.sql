-- CreateTable
CREATE TABLE "KeepAlive" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "lastRunAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KeepAlive_pkey" PRIMARY KEY ("id")
);
