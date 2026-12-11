-- [v0.5] Oświetlenie pod rezerwację: zapal przy check-inie (pierwsze otwarcie z biletu), zgaś N min po końcu
-- rezerwacji, gdy obiekt jest wolny. Migracja wyłącznie addytywna.
ALTER TYPE "AutomationKind" ADD VALUE IF NOT EXISTS 'BOOKING';
ALTER TABLE "Automation" ADD COLUMN "offAfterBookingMin" INTEGER;
