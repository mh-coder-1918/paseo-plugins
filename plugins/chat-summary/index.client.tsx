import type { PluginClientContext } from "@getpaseo/plugin/client";
import { installHeaderButtons } from "./client/header-buttons";
import { createSummaryStore } from "./client/summariser";
import { createSummaryPopover } from "./client/summary-popover";

export default function contribute(client: PluginClientContext) {
  const store = createSummaryStore(client.paseo);
  return installHeaderButtons(client, createSummaryPopover(store));
}
