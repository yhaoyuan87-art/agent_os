import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { EvalResult, Project } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export const EVAL_TYPES = {
  LINT: "LINT",
  TYPECHECK: "TYPECHECK",
  UNIT_TEST: "UNIT_TEST",
  BUILD: "BUILD",
} as const;

export const EVAL_STATUSES = {
  PASSED: "PASSED",
  FAILED: "FAILED",
  PARTIAL: "PARTIAL",
  SKIPPED: "SKIPPED",
} as const;

export type EvalType = (typeof EVAL_TYPES)[keyof typeof EVAL_TYPES];

type EvalRunOptions = {
  taskId?: string | null;
  types?: string[] | null;
};

type EvalGateOptions = {
  allowPartial?: boolean;
  types?: string[] | null;
};

type PackageJson = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};

type EvalAdapter = {
  id: string;
  label: string;
  detect: (workspace: string) => Promise<boolean>;
  resolveCommand: (type: EvalType, workspace: string) => Promise<string | null>;
};

type EvalTarget = {
  adapter: EvalAdapter;
  workspace: string;
};

export type EvalProfile = {
  adapterId: string | null;
  adapterLabel: string;
  targetCount: number;
  targetLabels: string[];
  workspace: string | null;
};

export type EvalGateCheck = {
  type: EvalType;
  status: string;
  passed: boolean;
  resultId: string | null;
  createdAt: Date | null;
};

export type EvalGateResult = {
  passed: boolean;
  allowPartial: boolean;
  requiredTypes: EvalType[];
  allowedStatuses: string[];
  checks: EvalGateCheck[];
  summary: string;
};

const OUTPUT_LIMIT = 20000;
const COMMAND_TIMEOUT_MS = 5 * 60 * 1000;
const MAX_WORKSPACE_SCAN_DEPTH = 3;
const MAX_WORKSPACE_SCAN_CANDIDATES = 80;
const DEFAULT_TYPES = Object.values(EVAL_TYPES);
const EVAL_ADAPTERS: EvalAdapter[] = [
  createDockerComposeAdapter(),
  createNodeAdapter(),
  createStaticHtmlAdapter(),
  createDenoAdapter(),
  createPythonAdapter(),
  createGoAdapter(),
  createRustAdapter(),
  createJavaAdapter(),
  createDotnetAdapter(),
  createPhpAdapter(),
  createRubyAdapter(),
  createDartAdapter(),
];

export async function listEvalResults(projectId: string) {
  return prisma.evalResult.findMany({
    where: { projectId },
    include: { task: true },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
}

export async function getEvalGate(
  projectId: string,
  options: EvalGateOptions = {},
): Promise<EvalGateResult> {
  const requiredTypes = normalizeEvalTypes(options.types);
  const allowedStatuses: string[] = options.allowPartial
    ? [EVAL_STATUSES.PASSED, EVAL_STATUSES.PARTIAL]
    : [EVAL_STATUSES.PASSED];
  const latestResults = await prisma.evalResult.findMany({
    where: {
      projectId,
      type: { in: requiredTypes },
    },
    orderBy: { createdAt: "desc" },
  });
  const latestByType = new Map<string, EvalResult>();

  for (const result of latestResults) {
    if (!latestByType.has(result.type)) {
      latestByType.set(result.type, result);
    }
  }

  const checks = requiredTypes.map((type) => {
    const result = latestByType.get(type);
    const status = result?.status ?? "NOT_RUN";

    return {
      type,
      status,
      passed: allowedStatuses.includes(status),
      resultId: result?.id ?? null,
      createdAt: result?.createdAt ?? null,
    };
  });
  const failedChecks = checks.filter((check) => !check.passed);
  const passed = failedChecks.length === 0;

  return {
    passed,
    allowPartial: Boolean(options.allowPartial),
    requiredTypes,
    allowedStatuses,
    checks,
    summary: passed
      ? "Eval 准入门已通过。"
      : `Eval 准入门阻塞：${failedChecks
          .map((check) => `${check.type}=${check.status}`)
          .join(", ")}。`,
  };
}

export async function runProjectEval(
  projectId: string,
  options: EvalRunOptions = {},
) {
  const project = await getProjectOrThrow(projectId);
  const profile = await getEvalProfile(project);
  const requestedTypes = normalizeEvalTypes(options.types);

  if (!profile.workspace) {
    return Promise.all(
      requestedTypes.map((type) =>
        createEvalResult({
          projectId: project.id,
          taskId: options.taskId,
          type,
          status: EVAL_STATUSES.SKIPPED,
          command: null,
          output: "Skipped: project repoPath is not configured or is not a valid directory.",
          durationMs: 0,
        }),
      ),
    );
  }

  const targets = profile.workspace
    ? await detectEvalTargets(profile.workspace)
    : [];

  if (!targets.length) {
    return Promise.all(
      requestedTypes.map((type) =>
        createEvalResult({
          projectId: project.id,
          taskId: options.taskId,
          type,
          status: EVAL_STATUSES.SKIPPED,
          command: null,
          output: "Skipped: no supported eval adapter matched this project.",
          durationMs: 0,
        }),
      ),
    );
  }

  const results: EvalResult[] = [];

  for (const type of requestedTypes) {
    const targetCommands = await Promise.all(
      targets.map(async (target) => ({
        ...target,
        command: await target.adapter.resolveCommand(type, target.workspace),
      })),
    );
    const runnableTargets = targetCommands.filter((target) => target.command);

    if (!runnableTargets.length) {
      results.push(
        await createEvalResult({
          projectId: project.id,
          taskId: options.taskId,
          type,
          status: EVAL_STATUSES.SKIPPED,
          command: null,
          output: `Skipped ${type}: detected ${profile.adapterLabel}, but no target has a supported command for this check.`,
          durationMs: 0,
        }),
      );
      continue;
    }

    const startedAt = Date.now();
    let status: string = EVAL_STATUSES.PASSED;
    let skippedTargetCount = 0;
    const outputs: string[] = [];

    for (const target of targetCommands) {
      const relativeWorkspace = formatRelativeWorkspace(
        profile.workspace,
        target.workspace,
      );

      if (!target.command) {
        skippedTargetCount += 1;
        outputs.push(
          [
            `## ${target.adapter.label} (${relativeWorkspace})`,
            `Skipped ${type}: no supported command for this check.`,
          ].join("\n"),
        );
        continue;
      }

      const execution = await executeCommand(target.command!, target.workspace);

      if (execution.exitCode !== 0) {
        status = EVAL_STATUSES.FAILED;
      }

      outputs.push(
        [
          `## ${target.adapter.label} (${relativeWorkspace})`,
          `$ ${target.command}`,
          "",
          execution.output || "No output.",
        ].join("\n"),
      );
    }

    if (status === EVAL_STATUSES.PASSED && skippedTargetCount > 0) {
      status = EVAL_STATUSES.PARTIAL;
    }

    results.push(
      await createEvalResult({
        projectId: project.id,
        taskId: options.taskId,
        type,
        status,
        command: runnableTargets
          .map(
            (target) =>
              `${formatRelativeWorkspace(profile.workspace, target.workspace)}: ${target.command}`,
          )
          .join(" && "),
        output: limitOutput(outputs.join("\n\n")),
        durationMs: Date.now() - startedAt,
      }),
    );
  }

  return results;
}

export async function getEvalProfile(
  projectIdOrProject: string | Project,
): Promise<EvalProfile> {
  const workspace = await getEvalWorkspace(projectIdOrProject);

  if (!workspace) {
    return {
      adapterId: null,
      adapterLabel: "没有有效的本地仓库路径",
      targetCount: 0,
      targetLabels: [],
      workspace: null,
    };
  }

  const targets = await detectEvalTargets(workspace);
  const targetLabels = targets.map((target) =>
    `${target.adapter.label} (${formatRelativeWorkspace(workspace, target.workspace)})`,
  );
  const adapterLabels = [...new Set(targets.map((target) => target.adapter.label))];

  return {
    adapterId:
      targets.length === 1 ? targets[0].adapter.id : targets.length ? "multi" : null,
    adapterLabel: adapterLabels.length
      ? adapterLabels.join(" + ")
      : "Unsupported project",
    targetCount: targets.length,
    targetLabels,
    workspace,
  };
}

export async function getEvalWorkspace(projectIdOrProject: string | Project) {
  const project =
    typeof projectIdOrProject === "string"
      ? await getProjectOrThrow(projectIdOrProject)
      : projectIdOrProject;

  if (project.repoPath) {
    const repoPath = path.resolve(project.repoPath);

    try {
      const stat = await fs.stat(repoPath);
      if (stat.isDirectory()) {
        return repoPath;
      }
    } catch {
      return null;
    }
  }

  return null;
}

function normalizeEvalTypes(types?: string[] | null) {
  if (!types?.length) {
    return DEFAULT_TYPES;
  }

  return types.map((type) => {
    const normalized = type.trim().toUpperCase();

    if (!DEFAULT_TYPES.includes(normalized as EvalType)) {
      throw new Error(`Unsupported eval type: ${type}`);
    }

    return normalized as EvalType;
  });
}

async function readPackageJson(workspace: string) {
  try {
    const content = await fs.readFile(path.join(workspace, "package.json"), "utf8");
    return JSON.parse(stripByteOrderMark(content)) as PackageJson;
  } catch {
    return null;
  }
}

async function detectEvalAdapter(workspace: string) {
  for (const adapter of EVAL_ADAPTERS) {
    if (await adapter.detect(workspace)) {
      return adapter;
    }
  }

  return null;
}

async function detectEvalTargets(workspace: string) {
  const targets: EvalTarget[] = [];
  const rootAdapter = await detectEvalAdapter(workspace);

  if (rootAdapter) {
    targets.push({ adapter: rootAdapter, workspace });
  }

  const candidates = await listCandidateWorkspaces(workspace);

  for (const candidate of candidates) {
    const adapter = await detectEvalAdapter(candidate);

    if (
      adapter &&
      !targets.some((target) => path.resolve(target.workspace) === path.resolve(candidate))
    ) {
      targets.push({ adapter, workspace: candidate });
    }
  }

  return targets;
}

async function listCandidateWorkspaces(workspace: string) {
  const candidates: string[] = [];
  const pending = [{ directory: workspace, depth: 0 }];

  try {
    while (pending.length && candidates.length < MAX_WORKSPACE_SCAN_CANDIDATES) {
      const current = pending.shift();

      if (!current || current.depth >= MAX_WORKSPACE_SCAN_DEPTH) {
        continue;
      }

      const entries = await fs.readdir(current.directory, { withFileTypes: true });

      for (const entry of entries) {
        if (
          !entry.isDirectory() ||
          isIgnoredWorkspace(entry.name) ||
          candidates.length >= MAX_WORKSPACE_SCAN_CANDIDATES
        ) {
          continue;
        }

        const candidate = path.join(current.directory, entry.name);
        candidates.push(candidate);
        pending.push({
          directory: candidate,
          depth: current.depth + 1,
        });
      }
    }
  } catch {
    return [];
  }

  return candidates;
}

function isIgnoredWorkspace(name: string) {
  if (name.startsWith(".") && name !== ".agent" && name !== ".agent-os") {
    return true;
  }

  return new Set([
    ".agent",
    ".agent-os",
    ".cache",
    ".git",
    ".idea",
    ".mypy_cache",
    ".next",
    ".pytest_cache",
    ".ruff_cache",
    ".turbo",
    ".venv",
    ".vscode",
    "__pycache__",
    "build",
    "coverage",
    "dist",
    "env",
    "node_modules",
    "out",
    "target",
    "vendor",
    "venv",
  ]).has(name);
}

function createNodeAdapter(): EvalAdapter {
  return {
    id: "node",
    label: "Node.js",
    detect: async (workspace) => fileExists(workspace, "package.json"),
    resolveCommand: async (type, workspace) => {
      const packageJson = await readPackageJson(workspace);
      const scripts = packageJson?.scripts ?? {};
      const packageManager = await detectNodePackageManager(workspace);

      if (type === EVAL_TYPES.LINT && scripts.lint) {
        return runScriptCommand(packageManager, "lint");
      }

      if (type === EVAL_TYPES.LINT && scripts.check) {
        return runScriptCommand(packageManager, "check");
      }

      if (type === EVAL_TYPES.TYPECHECK) {
        if (scripts.typecheck) {
          return runScriptCommand(packageManager, "typecheck");
        }

        if (scripts.check) {
          return runScriptCommand(packageManager, "check");
        }

        if (await fileExists(workspace, "tsconfig.json")) {
          return execCommand(packageManager, "tsc --noEmit");
        }
      }

      if (type === EVAL_TYPES.UNIT_TEST && scripts.test) {
        return runScriptCommand(packageManager, "test");
      }

      if (type === EVAL_TYPES.BUILD && scripts.build) {
        return runScriptCommand(packageManager, "build");
      }

      return null;
    },
  };
}

function createDockerComposeAdapter(): EvalAdapter {
  return {
    id: "docker-compose",
    label: "Docker Compose",
    detect: async (workspace) =>
      (await fileExists(workspace, "compose.yml")) ||
      (await fileExists(workspace, "docker-compose.yml")),
    resolveCommand: async (type, workspace) => {
      const composeFile = (await fileExists(workspace, "compose.yml"))
        ? "compose.yml"
        : "docker-compose.yml";

      if (
        type === EVAL_TYPES.LINT ||
        type === EVAL_TYPES.TYPECHECK ||
        type === EVAL_TYPES.BUILD ||
        type === EVAL_TYPES.UNIT_TEST
      ) {
        return `docker compose -f ${composeFile} config -q`;
      }

      return null;
    },
  };
}

function createStaticHtmlAdapter(): EvalAdapter {
  return {
    id: "static-html",
    label: "Static HTML",
    detect: async (workspace) =>
      (await fileExists(workspace, "index.html")) &&
      (await fileExists(workspace, "styles.css")) &&
      (await fileExists(workspace, "app.js")) &&
      !(await fileExists(workspace, "package.json")),
    resolveCommand: async (type) => {
      if (type === EVAL_TYPES.LINT || type === EVAL_TYPES.TYPECHECK) {
        return "node --check app.js";
      }

      if (type === EVAL_TYPES.UNIT_TEST) {
        return createStaticHtmlValidationCommand("interaction");
      }

      if (type === EVAL_TYPES.BUILD) {
        return createStaticHtmlValidationCommand("build");
      }

      return null;
    },
  };
}

function createStaticHtmlValidationCommand(kind: "build" | "interaction") {
  const script = `
const fs = require("fs");
const requiredFiles = ["index.html", "styles.css", "app.js"];
for (const file of requiredFiles) fs.accessSync(file);
const html = fs.readFileSync("index.html", "utf8");
const css = fs.readFileSync("styles.css", "utf8");
const js = fs.readFileSync("app.js", "utf8");
const failures = [];
function assertContract(condition, message) {
  if (!condition) failures.push(message);
}
function count(pattern, value) {
  return (value.match(pattern) || []).length;
}
function hasMojibake(value) {
  return /(?:\uFFFD|æ|ç|é|å|鐩|绋|鍙|龟)/.test(value);
}
assertContract(/<!doctype html>/i.test(html), "index.html must declare a doctype.");
assertContract(/<html[^>]+lang=/i.test(html), "index.html must set an html lang attribute.");
assertContract(/<meta[^>]+viewport/i.test(html), "index.html must include a viewport meta tag.");
assertContract(/<main[\\s>]/i.test(html), "index.html must include a main landmark.");
assertContract(/<h1[\\s>]/i.test(html), "index.html must include a primary h1.");
assertContract(/<script[^>]+app\\.js/i.test(html), "index.html must load app.js.");
assertContract(/<link[^>]+styles\\.css/i.test(html), "index.html must load styles.css.");
assertContract(!hasMojibake(html + css + js), "static files contain likely mojibake / encoding corruption.");
assertContract(css.includes("@media"), "styles.css must include responsive media rules.");
assertContract(/:focus-visible|:focus/.test(css), "styles.css must include keyboard focus styling.");
assertContract(/addEventListener|onclick|onchange|oninput/.test(js), "app.js must wire at least one interaction event.");
assertContract(/querySelector|getElementById/.test(js), "app.js must bind to rendered DOM nodes.");
assertContract(/empty/i.test(html + js) || /没有匹配|暂无|无结果/.test(html + js), "static site must include an empty-state path.");
if (${JSON.stringify(kind)} === "interaction") {
  const dataIds = [...js.matchAll(/\\bid\\s*:\\s*["']([^"']+)["']/g)].map((match) => match[1]);
  const isApiDriven = /fetch\\s*\\(|XMLHttpRequest|axios\\s*\\.|\\bAPI\\b|\\/api\\b/.test(js + html);
  if (isApiDriven) {
    assertContract(/fetch\\s*\\(|XMLHttpRequest|axios\\s*\\./.test(js), "API-driven static frontend must call backend endpoints from app.js.");
    assertContract(/catch\\s*\\(|try\\s*{|\\.ok\\b|status\\b/i.test(js), "API-driven static frontend must handle backend errors or response status.");
    assertContract(/loading|pending|running|progress|status/i.test(html + js), "API-driven static frontend must expose loading or runtime status.");
  } else {
    assertContract(dataIds.length >= 6, "app.js should include at least 6 structured seed entries for a useful MVP.");
    assertContract(new Set(dataIds).size === dataIds.length, "structured seed entry ids must be unique.");
  }
  assertContract(/filter|search|筛选|搜索/i.test(html + js), "static site must expose search or filtering.");
  assertContract(/detail|详情|selected|active/i.test(html + js), "static site must expose a detail or selected-item path.");
  assertContract(/aria-pressed|aria-selected|aria-live|aria-label/.test(html + js), "interactive controls need accessible state or labels.");
  if (/\\b(?:title|name|merchant|patient)\\s*:/.test(js) && /search|query/i.test(js)) {
    const searchExpressions = [...js.matchAll(/matchesSearch\\s*=[\\s\\S]*?;/gi)]
      .map((match) => match[0])
      .join("\\n");
    const searchLogic = searchExpressions || [...js.matchAll(/(?:searchText|haystack|query)[\\s\\S]{0,700}/gi)]
      .map((match) => match[0])
      .join("\\n");
    assertContract(
      /Object\\.(?:values|entries)\\s*\\(/.test(searchLogic) ||
        /\\.(?:title|name|merchant|patient)\\b/.test(searchLogic),
      "search logic should include the visible primary title/name/merchant fields or a whole-record searchable haystack.",
    );
  }
}
if (failures.length) {
  console.error(failures.map((failure) => "- " + failure).join("\\n"));
  process.exit(1);
}
console.log(${JSON.stringify(kind === "build" ? "Static site build contract passed." : "Static site interaction contract passed.")});
`;

  const encodedScript = Buffer.from(script, "utf8").toString("base64");

  return [
    "node",
    "-e",
    JSON.stringify(
      `eval(Buffer.from(${JSON.stringify(encodedScript)}, "base64").toString("utf8"))`,
    ),
  ].join(" ");
}

function createDenoAdapter(): EvalAdapter {
  return {
    id: "deno",
    label: "Deno",
    detect: async (workspace) =>
      (await fileExists(workspace, "deno.json")) ||
      (await fileExists(workspace, "deno.jsonc")),
    resolveCommand: async (type, workspace) => {
      const configText = await readProjectText(workspace, [
        "deno.json",
        "deno.jsonc",
      ]);

      if (type === EVAL_TYPES.LINT) {
        return "deno lint";
      }

      if (type === EVAL_TYPES.TYPECHECK) {
        return "deno check .";
      }

      if (type === EVAL_TYPES.UNIT_TEST) {
        return "deno test";
      }

      if (type === EVAL_TYPES.BUILD && configText.includes('"build"')) {
        return "deno task build";
      }

      return null;
    },
  };
}

function createPythonAdapter(): EvalAdapter {
  return {
    id: "python",
    label: "Python",
    detect: async (workspace) =>
      (await fileExists(workspace, "pyproject.toml")) ||
      (await fileExists(workspace, "requirements.txt")) ||
      (await fileExists(workspace, "setup.py")),
    resolveCommand: async (type, workspace) => {
      const projectText = await readProjectText(workspace, [
        "pyproject.toml",
        "requirements.txt",
        "setup.cfg",
        "tox.ini",
      ]);

      if (type === EVAL_TYPES.LINT) {
        if (projectText.includes("ruff")) {
          return "python -m ruff check .";
        }

        if (projectText.includes("flake8")) {
          return "python -m flake8";
        }
      }

      if (type === EVAL_TYPES.TYPECHECK && projectText.includes("mypy")) {
        return "python -m mypy .";
      }

      if (
        type === EVAL_TYPES.UNIT_TEST &&
        (projectText.includes("pytest") || (await directoryExists(workspace, "tests")))
      ) {
        return "python -m pytest";
      }

      if (type === EVAL_TYPES.BUILD) {
        return "python -m compileall .";
      }

      return null;
    },
  };
}

function createGoAdapter(): EvalAdapter {
  return {
    id: "go",
    label: "Go",
    detect: async (workspace) => fileExists(workspace, "go.mod"),
    resolveCommand: async (type, workspace) => {
      if (
        type === EVAL_TYPES.LINT &&
        ((await fileExists(workspace, ".golangci.yml")) ||
          (await fileExists(workspace, ".golangci.yaml")))
      ) {
        return "golangci-lint run";
      }

      if (type === EVAL_TYPES.LINT) {
        return "go test ./...";
      }

      if (type === EVAL_TYPES.TYPECHECK || type === EVAL_TYPES.UNIT_TEST) {
        return "go test ./...";
      }

      if (type === EVAL_TYPES.BUILD) {
        return "go build ./...";
      }

      return null;
    },
  };
}

function createRustAdapter(): EvalAdapter {
  return {
    id: "rust",
    label: "Rust",
    detect: async (workspace) => fileExists(workspace, "Cargo.toml"),
    resolveCommand: async (type) => {
      if (type === EVAL_TYPES.LINT) {
        return "cargo clippy --all-targets --all-features -- -D warnings";
      }

      if (type === EVAL_TYPES.TYPECHECK) {
        return "cargo check";
      }

      if (type === EVAL_TYPES.UNIT_TEST) {
        return "cargo test";
      }

      if (type === EVAL_TYPES.BUILD) {
        return "cargo build";
      }

      return null;
    },
  };
}

function createJavaAdapter(): EvalAdapter {
  return {
    id: "java",
    label: "Java",
    detect: async (workspace) =>
      (await fileExists(workspace, "pom.xml")) ||
      (await fileExists(workspace, "build.gradle")) ||
      (await fileExists(workspace, "build.gradle.kts")),
    resolveCommand: async (type, workspace) => {
      const command = await detectJavaBuildCommand(workspace);

      if (!command) {
        return null;
      }

      if (type === EVAL_TYPES.LINT) {
        if (await fileExists(workspace, "checkstyle.xml")) {
          return command.kind === "maven"
            ? `${command.base} checkstyle:check`
            : `${command.base} check`;
        }

        return null;
      }

      if (type === EVAL_TYPES.TYPECHECK) {
        return command.kind === "maven"
          ? `${command.base} -DskipTests compile`
          : `${command.base} classes`;
      }

      if (type === EVAL_TYPES.UNIT_TEST) {
        return `${command.base} test`;
      }

      if (type === EVAL_TYPES.BUILD) {
        return command.kind === "maven"
          ? `${command.base} -DskipTests package`
          : `${command.base} build -x test`;
      }

      return null;
    },
  };
}

function createDotnetAdapter(): EvalAdapter {
  return {
    id: "dotnet",
    label: ".NET",
    detect: async (workspace) =>
      (await hasFileExtension(workspace, ".sln")) ||
      (await hasFileExtension(workspace, ".csproj")) ||
      (await hasFileExtension(workspace, ".fsproj")) ||
      (await hasFileExtension(workspace, ".vbproj")),
    resolveCommand: async (type, workspace) => {
      if (type === EVAL_TYPES.LINT && (await fileExists(workspace, ".editorconfig"))) {
        return "dotnet format --verify-no-changes";
      }

      if (type === EVAL_TYPES.TYPECHECK || type === EVAL_TYPES.BUILD) {
        return "dotnet build";
      }

      if (type === EVAL_TYPES.UNIT_TEST) {
        return "dotnet test";
      }

      return null;
    },
  };
}

function createPhpAdapter(): EvalAdapter {
  return {
    id: "php",
    label: "PHP",
    detect: async (workspace) => fileExists(workspace, "composer.json"),
    resolveCommand: async (type, workspace) => {
      const composerJson = await readJsonFile<{
        scripts?: Record<string, unknown>;
      }>(workspace, "composer.json");
      const scripts = composerJson?.scripts ?? {};

      if (type === EVAL_TYPES.LINT && scripts.lint) {
        return "composer run lint";
      }

      if (type === EVAL_TYPES.TYPECHECK) {
        if (scripts.typecheck) {
          return "composer run typecheck";
        }

        if (await fileExists(workspace, "phpstan.neon")) {
          return "vendor\\bin\\phpstan analyse";
        }

        if (await fileExists(workspace, "psalm.xml")) {
          return "vendor\\bin\\psalm";
        }
      }

      if (type === EVAL_TYPES.UNIT_TEST) {
        if (scripts.test) {
          return "composer run test";
        }

        if (await fileExists(workspace, "phpunit.xml")) {
          return "vendor\\bin\\phpunit";
        }
      }

      if (type === EVAL_TYPES.BUILD && scripts.build) {
        return "composer run build";
      }

      return null;
    },
  };
}

function createRubyAdapter(): EvalAdapter {
  return {
    id: "ruby",
    label: "Ruby",
    detect: async (workspace) => fileExists(workspace, "Gemfile"),
    resolveCommand: async (type, workspace) => {
      const gemfile = await readProjectText(workspace, ["Gemfile"]);

      if (type === EVAL_TYPES.LINT && gemfile.includes("rubocop")) {
        return "bundle exec rubocop";
      }

      if (type === EVAL_TYPES.UNIT_TEST) {
        if (gemfile.includes("rspec") || (await directoryExists(workspace, "spec"))) {
          return "bundle exec rspec";
        }

        if (await fileExists(workspace, "bin/rails")) {
          return "bundle exec rails test";
        }
      }

      if (type === EVAL_TYPES.BUILD && (await fileExists(workspace, "bin/rails"))) {
        return "bundle exec rails zeitwerk:check";
      }

      return null;
    },
  };
}

function createDartAdapter(): EvalAdapter {
  return {
    id: "dart",
    label: "Dart/Flutter",
    detect: async (workspace) => fileExists(workspace, "pubspec.yaml"),
    resolveCommand: async (type, workspace) => {
      const pubspec = await readProjectText(workspace, ["pubspec.yaml"]);
      const tool = pubspec.includes("flutter:") ? "flutter" : "dart";

      if (type === EVAL_TYPES.LINT || type === EVAL_TYPES.TYPECHECK) {
        return `${tool} analyze`;
      }

      if (type === EVAL_TYPES.UNIT_TEST) {
        return `${tool} test`;
      }

      if (type === EVAL_TYPES.BUILD && tool === "flutter") {
        return "flutter build web";
      }

      return null;
    },
  };
}

async function createEvalResult(input: {
  projectId: string;
  taskId?: string | null;
  type: string;
  status: string;
  command: string | null;
  output: string;
  durationMs: number;
}) {
  return prisma.evalResult.create({
    data: {
      projectId: input.projectId,
      taskId: input.taskId || null,
      type: input.type,
      status: input.status,
      command: input.command,
      output: input.output,
      durationMs: input.durationMs,
    },
  });
}

function executeCommand(command: string, cwd: string) {
  return new Promise<{ exitCode: number | null; output: string }>((resolve) => {
    const child = spawn(command, [], {
      cwd,
      shell: true,
      windowsHide: true,
      env: createEvalEnvironment(),
      detached: process.platform !== "win32",
    });

    let output = "";
    let settled = false;
    const timeout = setTimeout(() => {
      settled = true;
      terminateProcessTree(child.pid);
      resolve({
        exitCode: 1,
        output: `${output}\n\n[Command timed out after ${COMMAND_TIMEOUT_MS / 1000}s]`,
      });
    }, COMMAND_TIMEOUT_MS);

    child.stdout.on("data", (data: Buffer) => {
      output += data.toString();
    });

    child.stderr.on("data", (data: Buffer) => {
      output += data.toString();
    });

    child.on("error", (error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      resolve({
        exitCode: 1,
        output: error.message,
      });
    });

    child.on("close", (exitCode) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      resolve({
        exitCode,
        output,
      });
    });
  });
}

function terminateProcessTree(pid?: number) {
  if (!pid) {
    return;
  }

  if (process.platform === "win32") {
    const killer = spawn("taskkill", ["/pid", String(pid), "/t", "/f"], {
      windowsHide: true,
      stdio: "ignore",
    });
    killer.on("error", () => {});
    return;
  }

  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      return;
    }
  }
}

function createEvalEnvironment(): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    CI: "1",
  };

  for (const key of Object.keys(environment)) {
    if (key.toLowerCase() === "node_env") {
      delete environment[key];
    }
  }

  return environment;
}

async function getProjectOrThrow(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });

  if (!project) {
    throw new Error("Project not found.");
  }

  return project;
}

function limitOutput(output: string) {
  if (output.length <= OUTPUT_LIMIT) {
    return output;
  }

  return `${output.slice(0, OUTPUT_LIMIT)}\n\n[Output truncated]`;
}

async function detectJavaBuildCommand(workspace: string) {
  if (await fileExists(workspace, "pom.xml")) {
    return {
      base: "mvn",
      kind: "maven" as const,
    };
  }

  if (await fileExists(workspace, "gradlew.bat")) {
    return {
      base: "gradlew.bat",
      kind: "gradle" as const,
    };
  }

  if (await fileExists(workspace, "gradlew")) {
    return {
      base: "./gradlew",
      kind: "gradle" as const,
    };
  }

  if (
    (await fileExists(workspace, "build.gradle")) ||
    (await fileExists(workspace, "build.gradle.kts"))
  ) {
    return {
      base: "gradle",
      kind: "gradle" as const,
    };
  }

  return null;
}

function formatRelativeWorkspace(root: string | null, workspace: string) {
  if (!root) {
    return workspace;
  }

  const relative = path.relative(root, workspace);
  return relative || ".";
}

async function readJsonFile<T>(workspace: string, fileName: string) {
  try {
    const content = await fs.readFile(path.join(workspace, fileName), "utf8");
    return JSON.parse(stripByteOrderMark(content)) as T;
  } catch {
    return null;
  }
}

function stripByteOrderMark(content: string) {
  return content.charCodeAt(0) === 0xfeff ? content.slice(1) : content;
}

async function detectNodePackageManager(workspace: string) {
  if (await fileExists(workspace, "pnpm-lock.yaml")) {
    return "pnpm";
  }

  if (await fileExists(workspace, "yarn.lock")) {
    return "yarn";
  }

  if ((await fileExists(workspace, "bun.lockb")) || (await fileExists(workspace, "bun.lock"))) {
    return "bun";
  }

  return "npm";
}

function runScriptCommand(packageManager: string, script: string) {
  if (packageManager === "npm") {
    return `npm run ${script}`;
  }

  return `${packageManager} run ${script}`;
}

function execCommand(packageManager: string, command: string) {
  if (packageManager === "pnpm") {
    return `pnpm exec ${command}`;
  }

  if (packageManager === "yarn") {
    return `yarn ${command}`;
  }

  if (packageManager === "bun") {
    return `bunx ${command}`;
  }

  return `npx ${command}`;
}

async function fileExists(workspace: string, fileName: string) {
  try {
    const stat = await fs.stat(path.join(workspace, fileName));
    return stat.isFile();
  } catch {
    return false;
  }
}

async function hasFileExtension(workspace: string, extension: string) {
  try {
    const entries = await fs.readdir(workspace, { withFileTypes: true });
    return entries.some((entry) => entry.isFile() && entry.name.endsWith(extension));
  } catch {
    return false;
  }
}

async function directoryExists(workspace: string, directoryName: string) {
  try {
    const stat = await fs.stat(path.join(workspace, directoryName));
    return stat.isDirectory();
  } catch {
    return false;
  }
}

async function readProjectText(workspace: string, fileNames: string[]) {
  const contents = await Promise.all(
    fileNames.map(async (fileName) => {
      try {
        return await fs.readFile(path.join(workspace, fileName), "utf8");
      } catch {
        return "";
      }
    }),
  );

  return contents.join("\n").toLowerCase();
}
