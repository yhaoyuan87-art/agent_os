import { createTask, listTasks } from "@/lib/tasks/task-service";

type TasksRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, context: TasksRouteContext) {
  try {
    const { projectId } = await context.params;
    const tasks = await listTasks(projectId);

    return Response.json({ tasks });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}

export async function POST(request: Request, context: TasksRouteContext) {
  try {
    const { projectId } = await context.params;
    const body = await request.json();
    const task = await createTask(projectId, body);

    return Response.json({ task }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
