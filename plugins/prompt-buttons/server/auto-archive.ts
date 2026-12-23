import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { ARCHIVE_YES } from "../shared/settings";

type PaseoApi = PluginHandlerContext["paseo"];

// How long after the press a chat keeps watching for ARCHIVE: yes, also covering presses whose send failed.
const ARM_TTL_MS = 6 * 60 * 60 * 1000;

interface Armed {
  armedAt: number;
  /** The turn answering the button, learned when it starts. Null until then. */
  turnId: string | null;
  started: boolean;
}

/** Strips Markdown a model may wrap the line in: `ARCHIVE: yes`, **ARCHIVE: yes**. */
function normalise(line: string): string {
  return line.replace(/[`*_>]/g, "").trim().toLowerCase();
}

export function endsWithArchiveYes(text: string): boolean {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const last = lines.at(-1);
  return last !== undefined && normalise(last) === ARCHIVE_YES.toLowerCase();
}

/** The final assistant message of one turn, or null when the turn can't be read. */
async function lastReply(paseo: PaseoApi, agentId: string, turnId: string | null): Promise<string | null> {
  const page = await paseo.agents.ref(agentId).timeline.refetch({ direction: "tail", limit: 1, wholeTurns: true });
  if (page.error) throw new Error(page.error);
  let reply: string | null = null;
  for (const entry of page.entries) {
    if (turnId !== null && entry.turnId !== undefined && entry.turnId !== turnId) continue;
    if (entry.item.type === "assistant_message" && entry.item.text.trim()) reply = entry.item.text;
  }
  return reply;
}

/**
 * Archives the workspace once its last chat is archived, so the sidebar entry goes too.
 * A workspace that still holds an open chat (another tab, a background helper) is left alone.
 */
async function archiveWorkspaceIfEmpty(paseo: PaseoApi, workspaceId: string): Promise<void> {
  let cursor: string | undefined;
  do {
    const page = await paseo.agents.list({ includeBackground: true, page: { limit: 200, cursor } });
    if (page.entries.some((entry) => entry.agent.workspaceId === workspaceId && !entry.agent.archivedAt)) return;
    cursor = page.pageInfo.hasMore ? (page.pageInfo.nextCursor ?? undefined) : undefined;
  } while (cursor);
  await paseo.workspaces.archive(workspaceId);
}

/**
 * Archives a chat once, after an "archive when done" button press, a reply ends with ARCHIVE: yes.
 * The reply to the press is checked first, then every later turn until the arm expires.
 * Runs on the daemon, so it works with the app closed.
 */
export function createAutoArchive() {
  const armed = new Map<string, Armed>();

  const prune = () => {
    const cutoff = Date.now() - ARM_TTL_MS;
    for (const [agentId, entry] of armed) if (entry.armedAt < cutoff) armed.delete(agentId);
  };

  return {
    arm(agentId: string) {
      prune();
      armed.set(agentId, { armedAt: Date.now(), turnId: null, started: false });
    },

    /** The next turn to start while armed is the one checked for ARCHIVE: yes. */
    turnStarted(agentId: string, turnId: string | null) {
      prune();
      const entry = armed.get(agentId);
      if (!entry || entry.started) return;
      entry.started = true;
      entry.turnId = turnId;
    },

    async turnEnded(
      paseo: PaseoApi,
      agentId: string,
      turnId: string | null,
      outcome: { kind: "completed" } | { kind: "failed" } | { kind: "canceled" },
    ) {
      const entry = armed.get(agentId);
      // A turn that was already running when the button was pressed ends first; it is not ours.
      if (!entry || !entry.started) return;
      if (entry.turnId !== null && turnId !== null && entry.turnId !== turnId) return;
      // Keep watching: a reply ending ARCHIVE: no often leads to a follow-up that lands everything
      // and then says ARCHIVE: yes. That later turn archives the chat too, until the arm expires.
      entry.started = false;
      entry.turnId = null;
      if (outcome.kind !== "completed") return;
      try {
        const reply = await lastReply(paseo, agentId, turnId);
        if (reply === null || !endsWithArchiveYes(reply)) return;
        armed.delete(agentId);
        const agent = paseo.agents.ref(agentId);
        await agent.refresh();
        const workspaceId = agent.workspaceId;
        await agent.archive();
        if (workspaceId !== null) await archiveWorkspaceIfEmpty(paseo, workspaceId);
      } catch (error) {
        console.error(`prompt-buttons: archiving ${agentId} after it finished failed`, error);
      }
    },
  };
}
