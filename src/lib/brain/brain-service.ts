import { promises as fs } from "node:fs";
import path from "node:path";
import type { BrainDocument, Project } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export const BRAIN_DOCUMENT_TYPES = {
  PRD: "PRD",
  ARCHITECTURE: "ARCHITECTURE",
  ROADMAP: "ROADMAP",
  BACKLOG: "BACKLOG",
  ADR: "ADR",
} as const;

export type BrainDocumentType =
  (typeof BRAIN_DOCUMENT_TYPES)[keyof typeof BRAIN_DOCUMENT_TYPES];

export type BrainDocumentWithContent = BrainDocument & {
  content: string;
  absolutePath: string;
  title: string;
};

const CORE_DOCUMENTS: Array<{
  type: BrainDocumentType;
  title: string;
  relativePath: string;
  template: string;
}> = [
  {
    type: BRAIN_DOCUMENT_TYPES.PRD,
    title: "PRD",
    relativePath: "brain/prd.md",
    template: "# PRD\n\n## Problem\n\n## Goals\n\n## Non-goals\n\n## User Stories\n\n",
  },
  {
    type: BRAIN_DOCUMENT_TYPES.ARCHITECTURE,
    title: "Architecture",
    relativePath: "brain/architecture.md",
    template:
      "# Architecture\n\n## Overview\n\n## System Boundaries\n\n## Data Model\n\n## Execution Flow\n\n",
  },
  {
    type: BRAIN_DOCUMENT_TYPES.ROADMAP,
    title: "Roadmap",
    relativePath: "brain/roadmap.md",
    template: "# Roadmap\n\n## Now\n\n## Next\n\n## Later\n\n",
  },
  {
    type: BRAIN_DOCUMENT_TYPES.BACKLOG,
    title: "Backlog",
    relativePath: "brain/backlog.md",
    template: "# Backlog\n\n## Ideas\n\n## Candidates\n\n## Deferred\n\n",
  },
];

export async function initializeBrain(projectId: string) {
  const project = await getProjectOrThrow(projectId);
  const brainRoot = await getBrainRoot(project);

  await fs.mkdir(path.join(brainRoot, "adr"), { recursive: true });

  for (const document of CORE_DOCUMENTS) {
    const absolutePath = resolveBrainPath(brainRoot, document.relativePath);
    await writeFileIfMissing(absolutePath, document.template);

    await prisma.brainDocument.upsert({
      where: {
        projectId_path: {
          projectId: project.id,
          path: document.relativePath,
        },
      },
      create: {
        projectId: project.id,
        type: document.type,
        path: document.relativePath,
      },
      update: {
        type: document.type,
      },
    });
  }

  return listBrainDocuments(project.id);
}

export async function listBrainDocuments(projectId: string) {
  const project = await getProjectOrThrow(projectId);
  const brainRoot = await getBrainRoot(project);
  await ensureCoreDocumentsIndexed(project.id);

  const documents = await prisma.brainDocument.findMany({
    where: { projectId: project.id },
    orderBy: [{ type: "asc" }, { createdAt: "asc" }],
  });

  return Promise.all(
    sortBrainDocuments(documents).map((document) =>
      attachBrainContent(document, brainRoot),
    ),
  );
}

export async function getBrainDocument(projectId: string, documentId: string) {
  const project = await getProjectOrThrow(projectId);
  const brainRoot = await getBrainRoot(project);

  const document = await prisma.brainDocument.findFirst({
    where: {
      id: documentId,
      projectId: project.id,
    },
  });

  if (!document) {
    throw new Error("Brain document not found.");
  }

  return attachBrainContent(document, brainRoot);
}

export async function updateBrainDocument(
  projectId: string,
  documentId: string,
  content: string,
) {
  const project = await getProjectOrThrow(projectId);
  const brainRoot = await getBrainRoot(project);

  const document = await prisma.brainDocument.findFirst({
    where: {
      id: documentId,
      projectId: project.id,
    },
  });

  if (!document) {
    throw new Error("Brain document not found.");
  }

  const absolutePath = resolveBrainPath(brainRoot, document.path);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, content, "utf8");

  const updatedDocument = await prisma.brainDocument.update({
    where: { id: document.id },
    data: {
      version: {
        increment: 1,
      },
    },
  });

  return attachBrainContent(updatedDocument, brainRoot);
}

export async function createAdrDocument(projectId: string, title: string) {
  const project = await getProjectOrThrow(projectId);
  const brainRoot = await getBrainRoot(project);
  const normalizedTitle = title.trim();

  if (!normalizedTitle) {
    throw new Error("ADR title is required.");
  }

  const datePrefix = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const slug = slugify(normalizedTitle) || "decision";
  const relativePath = await uniqueAdrPath(project.id, `${datePrefix}-${slug}.md`);
  const absolutePath = resolveBrainPath(brainRoot, relativePath);

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, createAdrTemplate(normalizedTitle), "utf8");

  return prisma.brainDocument.create({
    data: {
      projectId: project.id,
      type: BRAIN_DOCUMENT_TYPES.ADR,
      path: relativePath,
    },
  });
}

export async function getBrainWorkspace(projectId: string) {
  const project = await getProjectOrThrow(projectId);
  return getBrainRoot(project);
}

function sortBrainDocuments(documents: BrainDocument[]) {
  const order = new Map([
    [BRAIN_DOCUMENT_TYPES.PRD, 1],
    [BRAIN_DOCUMENT_TYPES.ARCHITECTURE, 2],
    [BRAIN_DOCUMENT_TYPES.ROADMAP, 3],
    [BRAIN_DOCUMENT_TYPES.BACKLOG, 4],
    [BRAIN_DOCUMENT_TYPES.ADR, 5],
  ]);

  return [...documents].sort((left, right) => {
    const typeOrder =
      (order.get(left.type as BrainDocumentType) ?? 99) -
      (order.get(right.type as BrainDocumentType) ?? 99);

    return typeOrder || left.path.localeCompare(right.path);
  });
}

async function ensureCoreDocumentsIndexed(projectId: string) {
  const project = await getProjectOrThrow(projectId);
  const brainRoot = await getBrainRoot(project);

  for (const document of CORE_DOCUMENTS) {
    await writeFileIfMissing(
      resolveBrainPath(brainRoot, document.relativePath),
      document.template,
    );

    await prisma.brainDocument.upsert({
      where: {
        projectId_path: {
          projectId,
          path: document.relativePath,
        },
      },
      create: {
        projectId,
        type: document.type,
        path: document.relativePath,
      },
      update: {
        type: document.type,
      },
    });
  }
}

async function attachBrainContent(document: BrainDocument, brainRoot: string) {
  const absolutePath = resolveBrainPath(brainRoot, document.path);
  const content = await readFileOrEmpty(absolutePath);

  return {
    ...document,
    content,
    absolutePath,
    title: getDocumentTitle(document),
  };
}

async function getProjectOrThrow(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
  });

  if (!project) {
    throw new Error("Project not found.");
  }

  return project;
}

async function getBrainRoot(project: Project) {
  if (project.brainRoot) {
    return path.resolve(project.brainRoot);
  }

  const brainRoot = path.join(await getProjectWorkspaceRoot(project), "brain");
  await prisma.project.update({
    where: { id: project.id },
    data: { brainRoot },
  });

  return brainRoot;
}

async function getProjectWorkspaceRoot(project: Project) {
  if (project.repoPath) {
    const repoPath = path.resolve(project.repoPath);

    try {
      const stat = await fs.stat(repoPath);
      if (stat.isDirectory()) {
        return repoPath;
      }
    } catch {
      // Fall back to the local workspace when the configured repo is unavailable.
    }
  }

  return path.join(
    /* turbopackIgnore: true */ process.cwd(),
    ".agent-os",
    "projects",
    project.id,
  );
}

function resolveBrainPath(brainRoot: string, relativePath: string) {
  const absolutePath = path.resolve(path.dirname(brainRoot), relativePath);
  const resolvedBrainRoot = path.resolve(brainRoot);

  if (
    absolutePath !== resolvedBrainRoot &&
    !absolutePath.startsWith(`${resolvedBrainRoot}${path.sep}`)
  ) {
    throw new Error("Brain document path is outside the brain directory.");
  }

  return absolutePath;
}

async function writeFileIfMissing(filePath: string, content: string) {
  try {
    await fs.access(filePath);
  } catch {
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, content, "utf8");
  }
}

async function readFileOrEmpty(filePath: string) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return "";
  }
}

async function uniqueAdrPath(projectId: string, fileName: string) {
  const baseName = fileName.replace(/\.md$/, "");
  let relativePath = `brain/adr/${fileName}`;
  let suffix = 2;

  while (
    await prisma.brainDocument.findUnique({
      where: {
        projectId_path: {
          projectId,
          path: relativePath,
        },
      },
    })
  ) {
    relativePath = `brain/adr/${baseName}-${suffix}.md`;
    suffix += 1;
  }

  return relativePath;
}

function getDocumentTitle(document: BrainDocument) {
  if (document.type === BRAIN_DOCUMENT_TYPES.ADR) {
    return path.basename(document.path, ".md");
  }

  const coreDocument = CORE_DOCUMENTS.find(
    (item) => item.type === document.type,
  );

  return coreDocument?.title ?? document.type;
}

function createAdrTemplate(title: string) {
  return `# ${title}\n\n## Status\n\nProposed\n\n## Context\n\n## Decision\n\n## Consequences\n\n`;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
