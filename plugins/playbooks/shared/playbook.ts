/** The playbook format, version 1. Plain values only: shared by every runtime. */

export const STEP_KINDS = ["agent", "skill", "script", "manual", "check"] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export const STEP_KIND_HINTS: Record<StepKind, string> = {
  agent: "An agent does it from the detail",
  skill: "Run the named Claude Code skill",
  script: "Run the command in `run`",
  manual: "A person does it",
  check: "Verify before going on",
};

export interface PlaybookInput {
  name: string;
  description?: string;
}

export interface PlaybookStep {
  id: string;
  title: string;
  kind?: StepKind;
  run?: string;
  detail?: string;
  done_when?: string;
  needs?: string[];
}

export interface Playbook {
  playbook: number;
  title: string;
  summary?: string;
  when?: string;
  inputs?: PlaybookInput[];
  steps: PlaybookStep[];
  guardrails?: string[];
  outputs?: string[];
}

/** A file is a playbook when its root map has a `playbook` key. */
export function isPlaybookRoot(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) && "playbook" in value;
}

const str = (value: unknown): string | undefined =>
  typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : undefined;

const strList = (value: unknown): string[] | undefined =>
  Array.isArray(value) ? value.map((item) => str(item) ?? "").filter((item) => item !== "") : undefined;

/**
 * Reads a parsed root into a playbook, tolerating hand-edited files: wrong types become blanks
 * and every problem is reported instead of thrown, so the panel can still show the rest.
 */
export function readPlaybook(root: unknown): { playbook: Playbook; problems: string[] } {
  const problems: string[] = [];
  const raw = (root ?? {}) as Record<string, unknown>;
  const version = Number(raw.playbook);
  if (version !== 1) problems.push(`Unknown playbook version \`${String(raw.playbook)}\`; this panel reads version 1.`);
  const title = str(raw.title) ?? "";
  if (!title) problems.push("The playbook has no `title`.");

  const rawSteps = Array.isArray(raw.steps) ? raw.steps : [];
  if (!Array.isArray(raw.steps)) problems.push("`steps` should be a list.");
  const steps: PlaybookStep[] = rawSteps.map((item, index) => {
    const step = (item ?? {}) as Record<string, unknown>;
    const kind = str(step.kind);
    if (kind && !STEP_KINDS.includes(kind as StepKind)) {
      problems.push(`Step ${index + 1} has kind \`${kind}\`; use one of ${STEP_KINDS.join(", ")}.`);
    }
    return {
      id: str(step.id) ?? "",
      title: str(step.title) ?? "",
      kind: STEP_KINDS.includes(kind as StepKind) ? (kind as StepKind) : undefined,
      run: str(step.run),
      detail: str(step.detail),
      done_when: str(step.done_when),
      needs: strList(step.needs),
    };
  });

  const ids = new Set<string>();
  steps.forEach((step, index) => {
    if (!step.id) problems.push(`Step ${index + 1} has no \`id\`.`);
    else if (ids.has(step.id)) problems.push(`Two steps share the id \`${step.id}\`.`);
    ids.add(step.id);
    if (!step.title) problems.push(`Step ${index + 1} has no \`title\`.`);
  });
  steps.forEach((step) => {
    for (const need of step.needs ?? []) {
      if (!ids.has(need)) problems.push(`Step \`${step.id}\` needs \`${need}\`, which is not a step id.`);
    }
  });

  const inputs = Array.isArray(raw.inputs)
    ? raw.inputs.map((item) => {
        const input = (item ?? {}) as Record<string, unknown>;
        return { name: str(input.name) ?? "", description: str(input.description) };
      })
    : undefined;

  return {
    playbook: {
      playbook: version,
      title,
      summary: str(raw.summary),
      when: str(raw.when),
      inputs,
      steps,
      guardrails: strList(raw.guardrails),
      outputs: strList(raw.outputs),
    },
    problems,
  };
}

/** The prompt the Run button sends: it points the agent at the file rather than pasting it. */
export function runPrompt(path: string, title: string): string {
  return [
    `Run the playbook "${title}" in ${path}.`,
    "Read the whole file first. Ask me for any of its inputs I have not given you, then work through the steps in order, starting a step only once every step it needs is done.",
    "For each step, follow its kind: run the named skill, run the script, do the agent work, or stop and hand a manual step to me. Treat each done_when as the check that the step is finished.",
    "The guardrails apply throughout. When you finish, report each step with done, skipped or blocked, and where its output is.",
  ].join("\n\n");
}
