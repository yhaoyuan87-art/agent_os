import { promises as fs } from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export type ProjectFormInput = {
  name: string;
  description?: string | null;
  repoPath?: string | null;
  githubRepoUrl?: string | null;
  status?: string | null;
};

const ACTIVE_STATUS = "ACTIVE";
const ARCHIVED_STATUS = "ARCHIVED";
const VALID_STATUSES = new Set([ACTIVE_STATUS, ARCHIVED_STATUS]);

export function normalizeProjectInput(input: ProjectFormInput) {
  const name = input.name.trim();

  if (!name) {
    throw new Error("Project name is required.");
  }

  const status = input.status?.trim().toUpperCase() || ACTIVE_STATUS;

  if (!VALID_STATUSES.has(status)) {
    throw new Error("Project status is invalid.");
  }

  return {
    name,
    description: optionalText(input.description),
    repoPath: optionalText(input.repoPath),
    githubRepoUrl: optionalText(input.githubRepoUrl),
    status,
  };
}

export async function listProjects() {
  return prisma.project.findMany({
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
  });
}

export async function getProject(projectId: string) {
  return prisma.project.findUnique({
    where: { id: projectId },
  });
}

export async function createProject(input: ProjectFormInput) {
  const data = normalizeProjectInput(input);
  const slug = await createUniqueSlug(data.name);

  return prisma.project.create({
    data: {
      ...data,
      slug,
    },
  });
}

export async function updateProject(projectId: string, input: ProjectFormInput) {
  const data = normalizeProjectInput(input);

  return prisma.project.update({
    where: { id: projectId },
    data,
  });
}

export async function deleteProject(projectId: string) {
  const project = await prisma.project.delete({
    where: { id: projectId },
  });

  await removeFallbackProjectWorkspace(project.id);

  return project;
}

export function projectSelect() {
  return {
    id: true,
    name: true,
    slug: true,
    description: true,
    repoPath: true,
    githubRepoUrl: true,
    brainRoot: true,
    agentRoot: true,
    status: true,
    createdAt: true,
    updatedAt: true,
  } satisfies Prisma.ProjectSelect;
}

async function createUniqueSlug(name: string) {
  const baseSlug = slugify(name) || "project";
  let slug = baseSlug;
  let suffix = 2;

  while (await prisma.project.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function optionalText(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

async function removeFallbackProjectWorkspace(projectId: string) {
  const runtimeRoot = path.resolve(process.cwd(), ".agent-os", "projects");
  const projectWorkspace = path.resolve(runtimeRoot, projectId);

  if (
    projectWorkspace !== runtimeRoot &&
    projectWorkspace.startsWith(`${runtimeRoot}${path.sep}`)
  ) {
    await fs.rm(projectWorkspace, { recursive: true, force: true });
  }
}
