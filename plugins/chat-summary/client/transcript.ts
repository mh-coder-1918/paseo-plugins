import type { getPaseoClient } from "@getpaseo/plugin/client";

type PaseoApi = ReturnType<typeof getPaseoClient>;
type TimelinePage = Awaited<ReturnType<ReturnType<PaseoApi["agents"]["ref"]>["timeline"]["refetch"]>>;
type Cursor = NonNullable<TimelinePage["startCursor"]>;

// How much of the chat goes to Codex, newest first. About 40k tokens: enough for long chats,
// small enough that one summary stays cheap. Older turns past this are left out.
const MAX_TRANSCRIPT_CHARS = 160_000;
// One very long message (a pasted log, a big plan) keeps its start and end only.
const MAX_MESSAGE_CHARS = 8_000;
const PAGE_LIMIT = 200;

export interface Transcript {
  text: string;
  /** User and assistant messages included. */
  messages: number;
  /** True when older turns were left out to stay under the size limit. */
  truncated: boolean;
}

function clip(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_MESSAGE_CHARS) return trimmed;
  const half = Math.floor(MAX_MESSAGE_CHARS / 2);
  return `${trimmed.slice(0, half)}\n[… ${trimmed.length - MAX_MESSAGE_CHARS} characters left out …]\n${trimmed.slice(-half)}`;
}

/**
 * The chat as plain "User:" / "Assistant:" turns. Tool calls and reasoning are skipped: the
 * assistant's own messages already say what it did, and leaving them out keeps the prompt small.
 */
export async function readTranscript(paseo: PaseoApi, agentId: string): Promise<Transcript> {
  const timeline = paseo.agents.ref(agentId).timeline;
  // Newest first; reversed at the end.
  const blocks: string[] = [];
  let latestTodo: string | null = null;
  let size = 0;
  let messages = 0;
  let truncated = false;
  let cursor: Cursor | null = null;

  for (;;) {
    const page: TimelinePage = cursor
      ? await timeline.refetch({ direction: "before", cursor, limit: PAGE_LIMIT, projection: "projected" })
      : await timeline.refetch({ direction: "tail", limit: PAGE_LIMIT, projection: "projected" });
    if (page.error) throw new Error(page.error);

    for (let index = page.entries.length - 1; index >= 0; index--) {
      const item = page.entries[index]!.item;
      let block: string | null = null;
      if (item.type === "user_message" && item.text.trim()) block = `User:\n${clip(item.text)}`;
      else if (item.type === "assistant_message" && item.text.trim()) block = `Assistant:\n${clip(item.text)}`;
      else if (item.type === "todo" && latestTodo === null && item.items.length > 0) {
        latestTodo = item.items
          .map((task) => `- [${task.completed ? "x" : " "}] ${task.text}`)
          .join("\n");
      }
      if (!block) continue;
      if (size + block.length > MAX_TRANSCRIPT_CHARS && messages > 0) {
        truncated = true;
        break;
      }
      blocks.push(block);
      size += block.length;
      messages += 1;
    }

    if (truncated || !page.hasOlder || !page.startCursor) break;
    cursor = page.startCursor;
  }

  blocks.reverse();
  if (truncated) blocks.unshift("[Earlier part of the chat left out because it is long.]");
  if (latestTodo) blocks.push(`The assistant's latest task list:\n${latestTodo}`);
  return { text: blocks.join("\n\n"), messages, truncated };
}
