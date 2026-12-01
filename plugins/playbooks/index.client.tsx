import type { PluginClientContext } from "@getpaseo/plugin/client";
import { PlaybookPanel } from "./client/panel";

export default function contribute(client: PluginClientContext) {
  // Paseo asks which viewer to use for .yaml once; "Open with…" switches per file.
  return client.addFilePanel({
    id: "playbook",
    title: "Playbook",
    icon: "ListChecks",
    files: { extensions: ["yaml", "yml"] },
    Component: PlaybookPanel,
  });
}
