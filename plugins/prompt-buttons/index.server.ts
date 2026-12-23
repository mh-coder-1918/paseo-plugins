import type { PluginServerContext } from "@getpaseo/plugin/server";
import { createAutoArchive } from "./server/auto-archive";
import { armArchiveRpc, promptButtonsSettings } from "./shared/settings";

export default function contribute(server: PluginServerContext) {
  server.registerSettings(promptButtonsSettings);
  const autoArchive = createAutoArchive();
  server.handle(armArchiveRpc, ({ agentId }) => {
    autoArchive.arm(agentId);
    return {};
  });
  const stopHooks = [
    server.addHook("agent.turn.before", async ({ agent, turnId }) => {
      autoArchive.turnStarted(agent.id, turnId);
    }),
    server.addHook("agent.turn.after", async ({ agent, turnId, outcome }, context) => {
      await autoArchive.turnEnded(context.paseo, agent.id, turnId, outcome);
    }),
  ];
  return () => {
    for (const stop of stopHooks) stop();
  };
}
