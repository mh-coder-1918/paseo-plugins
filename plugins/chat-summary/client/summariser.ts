import { getPaseoClient, type PluginHostSummary } from "@getpaseo/plugin/client";
import { readTranscript } from "./transcript";

// The plain SDK API: the plugin's own host and hosts borrowed with getPaseoClient both fit it.
type PaseoApi = ReturnType<typeof getPaseoClient>;
type ProviderEntry = Awaited<ReturnType<PaseoApi["providers"]["snapshot"]>>["entries"][number];

// A fast, cheap Codex model is plenty for a summary. Used when the host offers it; otherwise
// the host's default Codex model runs.
const PREFERRED_MODELS = ["gpt-6-luna"];
// The lowest reasoning effort the model offers, to spend as few tokens as possible.
const LOW_THINKING = ["minimal", "low"];
// Long chats take a while to read; give up after this and archive the helper.
const RUN_TIMEOUT_MS = 4 * 60_000;

const SYSTEM_PROMPT = [
  "You summarise a conversation between a user and an AI coding assistant.",
  "The user reads your summary to decide quickly what else needs to be done in that chat.",
  "You only read the transcript you are given. Do not run commands, read files, or use any tools.",
].join(" ");

function buildPrompt(transcript: string): string {
  return `Summarise the chat below. Write in English, in Markdown, under 250 words, using exactly these sections and leaving out a section that would be empty:

## Goal
One or two sentences: what the user is trying to achieve.

## Done
Bullets: what has been completed or settled so far.

## Open
Bullets: what is unfinished, failed, waiting on the user, or was proposed but not yet agreed. Include questions the assistant asked that the user has not answered.

## Next
One line: the most useful next thing the user could ask for.

Be concrete (file names, commands, decisions). Do not invent anything the transcript does not say.

<transcript>
${transcript}
</transcript>`;
}

export interface Summary {
  text: string;
  /** When the summary was made (ms since epoch). */
  at: number;
  messages: number;
  truncated: boolean;
  /** Host and model that wrote it, for the footer. */
  ranOn: string;
  model: string;
}

export interface SummaryState {
  summary: Summary | null;
  /** What is happening now, or null when nothing runs. */
  running: string | null;
  error: string | null;
}

const EMPTY: SummaryState = { summary: null, running: null, error: null };

interface CodexTarget {
  api: PaseoApi;
  hostLabel: string;
  /** Workspace the hidden helper agent runs in. */
  workspaceId: string;
  provider: string;
  thinkingOptionId?: string;
  model: string;
}

function usableCodex(entries: readonly ProviderEntry[]): ProviderEntry | null {
  return entries.find((entry) => entry.provider === "codex" && entry.enabled && entry.status === "ready") ?? null;
}

function targetFor(entry: ProviderEntry, api: PaseoApi, hostLabel: string, workspaceId: string): CodexTarget {
  const models = entry.models ?? [];
  const model =
    models.find((candidate) => PREFERRED_MODELS.includes(candidate.id)) ??
    models.find((candidate) => candidate.isDefault) ??
    null;
  const thinking = model?.thinkingOptions?.find((option) => LOW_THINKING.includes(option.id));
  return {
    api,
    hostLabel,
    workspaceId,
    provider: model ? `codex/${model.id}` : "codex",
    model: model?.label ?? "Codex default",
    ...(thinking ? { thinkingOptionId: thinking.id } : {}),
  };
}

async function codexEntry(api: PaseoApi): Promise<ProviderEntry | null> {
  let { entries } = await api.providers.snapshot();
  if (entries.some((entry) => entry.provider === "codex" && entry.status === "loading")) {
    ({ entries } = await api.providers.waitForReady());
  }
  return usableCodex(entries);
}

/**
 * Codex on the chat's own host when it has it; otherwise the first other online host that has
 * Codex, with the helper placed in one of that host's workspaces. The helper only reads the
 * transcript in its prompt, so which workspace it sits in does not matter.
 */
async function findCodex(
  paseo: PaseoApi,
  own: { id: string; label: string },
  workspaceId: string,
  hosts: readonly PluginHostSummary[],
): Promise<CodexTarget> {
  const local = await codexEntry(paseo);
  if (local) return targetFor(local, paseo, own.label, workspaceId);

  for (const host of hosts) {
    if (host.serverId === own.id || host.status !== "online") continue;
    try {
      const api = getPaseoClient(host.serverId);
      const entry = await codexEntry(api);
      if (!entry) continue;
      const { entries } = await api.workspaces.list({ page: { limit: 1 } });
      const workspace = entries[0];
      if (workspace) return targetFor(entry, api, host.label, workspace.id);
    } catch (error) {
      console.error(`chat-summary: checking ${host.label} for Codex failed`, error);
    }
  }
  throw new Error(
    `Codex is not available on ${own.label} or on any other connected host. Set it up in Settings → Providers on one of them.`,
  );
}

async function runCodex(target: CodexTarget, transcript: string): Promise<string> {
  const helper = await target.api.workspaces.ref(target.workspaceId).agents.create({
    title: "Chat summary",
    background: true,
    labels: { "chat-summary": "helper" },
    config: {
      provider: target.provider,
      systemPrompt: SYSTEM_PROMPT,
      ...(target.thinkingOptionId ? { thinkingOptionId: target.thinkingOptionId } : {}),
    },
    prompt: buildPrompt(transcript),
  });
  try {
    const result = await helper.waitForFinish(RUN_TIMEOUT_MS);
    if (result.status === "idle" && result.lastMessage?.trim()) return result.lastMessage.trim();
    if (result.status === "timeout") throw new Error("Codex took too long to answer.");
    if (result.status === "permission") throw new Error("Codex asked for a permission instead of answering.");
    throw new Error(result.error ?? "Codex returned no summary.");
  } finally {
    // The helper is hidden but still kept by the daemon until archived.
    await helper.archive().catch((error: unknown) => {
      console.error("chat-summary: archiving the helper agent failed", error);
    });
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Summaries kept in the app's memory, one per chat. Nothing runs unless `summarise` is called,
 * and a run keeps going if the popover is closed.
 */
export function createSummaryStore(paseo: PaseoApi) {
  const states = new Map<string, SummaryState>();
  const listeners = new Set<() => void>();

  const set = (agentId: string, patch: Partial<SummaryState>) => {
    states.set(agentId, { ...(states.get(agentId) ?? EMPTY), ...patch });
    for (const listener of listeners) listener();
  };

  return {
    get(agentId: string): SummaryState {
      return states.get(agentId) ?? EMPTY;
    },
    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async summarise(input: {
      agentId: string;
      workspaceId: string;
      host: { id: string; label: string };
      hosts: readonly PluginHostSummary[];
    }): Promise<void> {
      const { agentId } = input;
      if (states.get(agentId)?.running) return;
      set(agentId, { running: "Reading the chat…", error: null });
      try {
        const transcript = await readTranscript(paseo, agentId);
        if (transcript.messages === 0) throw new Error("This chat has no messages yet.");
        set(agentId, { running: "Finding Codex…" });
        const target = await findCodex(paseo, input.host, input.workspaceId, input.hosts);
        set(agentId, { running: `Codex is summarising on ${target.hostLabel}…` });
        const text = await runCodex(target, transcript.text);
        set(agentId, {
          running: null,
          summary: {
            text,
            at: Date.now(),
            messages: transcript.messages,
            truncated: transcript.truncated,
            ranOn: target.hostLabel,
            model: target.model,
          },
        });
      } catch (error) {
        console.error("chat-summary: summarising failed", error);
        set(agentId, { running: null, error: describe(error) });
      }
    },
  };
}

export type SummaryStore = ReturnType<typeof createSummaryStore>;
