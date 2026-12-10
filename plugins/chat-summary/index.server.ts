import type { PluginServerContext } from "@getpaseo/plugin/server";
import { codexHostSettings } from "./shared/settings";

// The server entry only stores the "Codex runs on" setting; all other work happens in the app.
export default function contribute(server: PluginServerContext) {
  server.registerSettings(codexHostSettings);
  return () => {};
}
