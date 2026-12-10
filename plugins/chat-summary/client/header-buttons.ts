import type { PluginButtonContentProps, PluginButtonRegistration, PluginClientContext } from "@getpaseo/plugin/client";
import type { ComponentType } from "react";

type PaseoApi = PluginClientContext["paseo"];
type WorkspaceList = Awaited<ReturnType<PaseoApi["workspaces"]["list"]>>;

// The daemon rejects pages larger than 200; later pages are fetched with the cursor.
const PAGE_LIMIT = 200;

/** Keeps one "Chat summary" header button on every workspace of this host. */
export function installHeaderButtons(
  client: PluginClientContext,
  Content: ComponentType<PluginButtonContentProps>,
): () => void {
  const paseo = client.paseo;
  const workspaces = new Set<string>();
  const buttons = new Map<string, PluginButtonRegistration>();
  let disposed = false;
  let unsubscribe: (() => void) | undefined;
  let release: (() => Promise<void>) | undefined;

  const onError = (error: unknown) => {
    if (!disposed) console.error("chat-summary: watching workspaces failed", error);
  };

  const reconcile = () => {
    if (disposed) return;
    for (const [workspaceId, button] of buttons) {
      if (workspaces.has(workspaceId)) continue;
      button.remove();
      buttons.delete(workspaceId);
    }
    for (const workspaceId of workspaces) {
      if (buttons.has(workspaceId)) continue;
      buttons.set(
        workspaceId,
        client.addHeaderButton({
          id: "chat-summary",
          workspaceId,
          button: {
            title: "Summarise this chat",
            icon: "ScrollText",
            behavior: { kind: "popover", Content },
          },
        }),
      );
    }
  };

  const loadRest = async (cursor: string | null) => {
    while (cursor && !disposed) {
      const page = await paseo.workspaces.list({ page: { limit: PAGE_LIMIT, cursor } });
      for (const workspace of page.entries) workspaces.add(workspace.id);
      cursor = page.pageInfo.hasMore ? page.pageInfo.nextCursor : null;
    }
  };

  const replace = (snapshot: WorkspaceList) => {
    workspaces.clear();
    for (const workspace of snapshot.entries) workspaces.add(workspace.id);
    reconcile();
    const { hasMore, nextCursor } = snapshot.pageInfo;
    if (hasMore) loadRest(nextCursor).then(reconcile, onError);
  };

  paseo.workspaces.list({ subscribe: {}, page: { limit: PAGE_LIMIT } }).then((result) => {
    const { subscription } = result;
    release = () => subscription.release();
    if (disposed) {
      void release();
      return;
    }
    replace(result);
    unsubscribe = subscription.subscribe({
      snapshot: replace,
      update: (message) => {
        if (message.type !== "workspace_update") return;
        const update = message.payload;
        if (update.kind === "upsert") workspaces.add(update.workspace.id);
        else workspaces.delete(update.id);
        reconcile();
      },
      error: onError,
    });
  }, onError);

  return () => {
    disposed = true;
    unsubscribe?.();
    void release?.();
    for (const button of buttons.values()) button.remove();
    buttons.clear();
  };
}
