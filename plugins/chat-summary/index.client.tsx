import type { PluginClientContext } from "@getpaseo/plugin/client";
import { installHeaderButtons } from "./client/header-buttons";
import { CodexHostSettingsScreen, SETTINGS_SCREEN_ID } from "./client/settings-screen";
import { createSummaryStore } from "./client/summariser";
import { createSummaryPopover } from "./client/summary-popover";

export default function contribute(client: PluginClientContext) {
  const store = createSummaryStore(client.paseo);
  const removeSettings = client.addSettingsScreen({
    id: SETTINGS_SCREEN_ID,
    title: "Chat summary",
    icon: "ScrollText",
    Component: CodexHostSettingsScreen,
  });
  const removeButtons = installHeaderButtons(client, createSummaryPopover(store));
  return () => {
    removeButtons();
    void removeSettings();
  };
}
