"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createAdrDocument,
  updateBrainDocument,
} from "@/lib/brain/brain-service";

export async function updateBrainDocumentAction(
  projectId: string,
  documentId: string,
  formData: FormData,
) {
  await updateBrainDocument(
    projectId,
    documentId,
    String(formData.get("content") ?? ""),
  );

  revalidatePath(`/projects/${projectId}/brain`);
  redirect(`/projects/${projectId}/brain?doc=${documentId}`);
}

export async function createAdrDocumentAction(
  projectId: string,
  formData: FormData,
) {
  const document = await createAdrDocument(
    projectId,
    String(formData.get("title") ?? ""),
  );

  revalidatePath(`/projects/${projectId}/brain`);
  redirect(`/projects/${projectId}/brain?doc=${document.id}`);
}
