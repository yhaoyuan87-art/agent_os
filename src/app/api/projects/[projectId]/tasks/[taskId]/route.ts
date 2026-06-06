import {
  deleteTask,
  getTask,
  updateTask,
} from "@/lib/tasks/task-service";

type TaskRouteContext = {
  params: Promise<{ projectId: string; taskId: string }>;
};

export async function GET(_request: Request, context: TaskRouteContext) {
  try {
    const { projectId, taskId } = await context.params;
    const task = await getTask(projectId, taskId);

    if (!task) {
      return Response.json({ error: "Task not found." }, { status: 404 });
    }

    return Response.json({ task });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}

export async function PATCH(request: Request, context: TaskRouteContext) {
  try {
    const { projectId, taskId } = await context.params;
    const body = await request.json();
    const task = await updateTask(projectId, taskId, body);

    return Response.json({ task });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}

export async function DELETE(_request: Request, context: TaskRouteContext) {
  try {
    const { projectId, taskId } = await context.params;
    await deleteTask(projectId, taskId);

    return new Response(null, { status: 204 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 404 },
    );
  }
}
