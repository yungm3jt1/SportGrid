-- CreateEnum
CREATE TYPE "OutputKind" AS ENUM ('LIGHT', 'SERVO_ACCESS');

-- CreateEnum
CREATE TYPE "OutputAction" AS ENUM ('SET_OUTPUT', 'PULSE_SERVO');

-- CreateEnum
CREATE TYPE "DeviceCommandStatus" AS ENUM ('REQUESTED', 'DELIVERED', 'ACKED', 'FAILED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "CommandSource" AS ENUM ('MANUAL', 'AUTOMATION');

-- CreateEnum
CREATE TYPE "AutomationKind" AS ENUM ('SCHEDULE', 'RULE');

-- CreateEnum
CREATE TYPE "AutomationRunResult" AS ENUM ('PENDING', 'ACKED', 'FAILED', 'EXPIRED', 'SKIPPED');

-- CreateTable
CREATE TABLE "DeviceOutput" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "kind" "OutputKind" NOT NULL,
    "label" TEXT NOT NULL,
    "gpio" INTEGER NOT NULL,
    "activeHigh" BOOLEAN NOT NULL DEFAULT true,
    "servoClosedDeg" INTEGER NOT NULL DEFAULT 0,
    "servoOpenDeg" INTEGER NOT NULL DEFAULT 90,
    "pulseMs" INTEGER NOT NULL DEFAULT 3000,
    "sensorGpio" INTEGER,
    "nominalPowerW" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "reportedState" TEXT,
    "reportedLevel" INTEGER,
    "reportedAt" TIMESTAMP(3),
    "verifiedState" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeviceOutput_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceCommand" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "outputId" TEXT NOT NULL,
    "outputKey" TEXT NOT NULL,
    "gpio" INTEGER NOT NULL,
    "action" "OutputAction" NOT NULL,
    "desiredState" TEXT NOT NULL,
    "durationMs" INTEGER,
    "requestId" TEXT NOT NULL,
    "source" "CommandSource" NOT NULL,
    "actorId" TEXT,
    "automationId" TEXT,
    "status" "DeviceCommandStatus" NOT NULL DEFAULT 'REQUESTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "deliveredAt" TIMESTAMP(3),
    "deliveryCount" INTEGER NOT NULL DEFAULT 0,
    "ackAt" TIMESTAMP(3),
    "reason" TEXT,
    "reportedState" TEXT,
    "reportedLevel" INTEGER,

    CONSTRAINT "DeviceCommand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Automation" (
    "id" TEXT NOT NULL,
    "outputId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "AutomationKind" NOT NULL,
    "timeOfDay" TEXT,
    "onLongerThanMin" INTEGER,
    "requireNoBooking" BOOLEAN NOT NULL DEFAULT false,
    "action" TEXT NOT NULL DEFAULT 'OFF',
    "baselineOnMin" INTEGER NOT NULL DEFAULT 60,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "lastRunAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Automation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationRun" (
    "id" TEXT NOT NULL,
    "automationId" TEXT NOT NULL,
    "slotKey" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "firedAt" TIMESTAMP(3) NOT NULL,
    "commandId" TEXT,
    "result" "AutomationRunResult" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,

    CONSTRAINT "AutomationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnergySettings" (
    "id" TEXT NOT NULL,
    "pricePlnPerKwh" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "EnergySettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeviceRuntime" (
    "deviceId" TEXT NOT NULL,
    "protocolVersion" INTEGER NOT NULL DEFAULT 1,
    "lastHeartbeatAt" TIMESTAMP(3),
    "lastPollAt" TIMESTAMP(3),
    "ip" TEXT,
    "rssi" INTEGER,
    "uptimeS" INTEGER,
    "freeHeap" INTEGER,
    "configVersion" TEXT,
    "configError" TEXT,
    "offlineLoggedAt" TIMESTAMP(3),

    CONSTRAINT "DeviceRuntime_pkey" PRIMARY KEY ("deviceId")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeviceOutput_deviceId_key_key" ON "DeviceOutput"("deviceId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceOutput_deviceId_gpio_key" ON "DeviceOutput"("deviceId", "gpio");

-- CreateIndex
CREATE UNIQUE INDEX "DeviceCommand_requestId_key" ON "DeviceCommand"("requestId");

-- CreateIndex
CREATE INDEX "DeviceCommand_deviceId_status_createdAt_idx" ON "DeviceCommand"("deviceId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "DeviceCommand_outputId_createdAt_idx" ON "DeviceCommand"("outputId", "createdAt");

-- CreateIndex
CREATE INDEX "AutomationRun_automationId_firedAt_idx" ON "AutomationRun"("automationId", "firedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AutomationRun_automationId_slotKey_key" ON "AutomationRun"("automationId", "slotKey");

-- AddForeignKey
ALTER TABLE "DeviceOutput" ADD CONSTRAINT "DeviceOutput_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceCommand" ADD CONSTRAINT "DeviceCommand_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceCommand" ADD CONSTRAINT "DeviceCommand_outputId_fkey" FOREIGN KEY ("outputId") REFERENCES "DeviceOutput"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Automation" ADD CONSTRAINT "Automation_outputId_fkey" FOREIGN KEY ("outputId") REFERENCES "DeviceOutput"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AutomationRun" ADD CONSTRAINT "AutomationRun_automationId_fkey" FOREIGN KEY ("automationId") REFERENCES "Automation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeviceRuntime" ADD CONSTRAINT "DeviceRuntime_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

