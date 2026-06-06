"use server";

import { revalidatePath } from "next/cache";
import { runProjectTools } from "@/lib/tools/tool-service";

export async function runToolAction(projectId: string, formData: FormData) {
  const toolId = String(formData.get("toolId") ?? "all");

  await runProjectTools(projectId, { toolId });
  revalidatePath(`/projects/${projectId}/tools`);
}
