import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

/**
 * Which host runs Codex for this installation's chats. An empty `serverId` means the chat's own
 * host. There is no fallback: a chat is never sent to a host that was not chosen here.
 */
export const codexHostSettings = defineSettings({
  id: "codex-host",
  scope: "host",
  version: 1,
  schema: z.object({ serverId: z.string().default("") }),
});
