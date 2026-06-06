-- CreateTable
CREATE TABLE "EvalResult" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "taskId" TEXT,
    "runId" TEXT,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "command" TEXT,
    "output" TEXT,
    "durationMs" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvalResult_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EvalResult_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "EvalResult_projectId_createdAt_idx" ON "EvalResult"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "EvalResult_projectId_type_idx" ON "EvalResult"("projectId", "type");

-- CreateIndex
CREATE INDEX "EvalResult_taskId_idx" ON "EvalResult"("taskId");
