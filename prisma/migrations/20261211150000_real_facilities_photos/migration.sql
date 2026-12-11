-- [v0.5] Prawdziwe obiekty z OSM + zdjęcia (Commons / zarządca). WYŁĄCZNIE addytywnie:
-- nowe typy, kolumny z wartościami domyślnymi / NULL, nowa tabela i indeksy. Baza :5433 jest współdzielona.

-- CreateEnum
CREATE TYPE "FacilitySource" AS ENUM ('PILOT', 'OSM');

-- CreateEnum
CREATE TYPE "PhotoSource" AS ENUM ('WIKIMEDIA', 'OSM', 'OWNER');

-- AlterTable
ALTER TABLE "Facility" ADD COLUMN     "addressVerified" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "dataNote" TEXT,
ADD COLUMN     "osmRef" TEXT,
ADD COLUMN     "shortName" TEXT,
ADD COLUMN     "source" "FacilitySource" NOT NULL DEFAULT 'PILOT';

-- AlterTable
ALTER TABLE "School" ADD COLUMN     "osmRef" TEXT;

-- CreateTable
CREATE TABLE "FacilityPhoto" (
    "id" TEXT NOT NULL,
    "facilityId" TEXT NOT NULL,
    "source" "PhotoSource" NOT NULL,
    "externalKey" TEXT,
    "url" TEXT,
    "bytes" BYTEA,
    "sha256" TEXT,
    "mime" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "alt" TEXT NOT NULL,
    "caption" TEXT,
    "author" TEXT,
    "licence" TEXT,
    "licenceUrl" TEXT,
    "sourceUrl" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FacilityPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FacilityPhoto_facilityId_source_position_idx" ON "FacilityPhoto"("facilityId", "source", "position");

-- CreateIndex
CREATE UNIQUE INDEX "FacilityPhoto_facilityId_externalKey_key" ON "FacilityPhoto"("facilityId", "externalKey");

-- CreateIndex
CREATE UNIQUE INDEX "Facility_osmRef_key" ON "Facility"("osmRef");

-- CreateIndex
CREATE UNIQUE INDEX "School_osmRef_key" ON "School"("osmRef");

-- AddForeignKey
ALTER TABLE "FacilityPhoto" ADD CONSTRAINT "FacilityPhoto_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE CASCADE ON UPDATE CASCADE;

