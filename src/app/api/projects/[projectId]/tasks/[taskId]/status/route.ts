import { updateTaskStatus } from "@/lib/tasks/task-service";

type TaskStatusRouteContext = {
  params: Promise<{ projectId: string; taskId: string }>;
};

export async function POST(
  request: Request,
  context: TaskStatusRouteContext,
) {
  try {
    const { projectId, taskId } = await context.params;
    const body = await request.json();
    const task = await updateTaskStatus(
      projectId,
      taskId,
      String(body.status ?? ""),
      typeof body.note === "string" ? body.note : null,
    );

    return Response.json({ task });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
