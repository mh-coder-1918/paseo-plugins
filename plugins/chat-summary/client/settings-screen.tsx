import { type PluginSurfaceProps, useHosts, useSettings } from "@getpaseo/plugin/client";
import { SettingsCard, SettingsRow, SettingsSection, SettingsSelect } from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { codexHostSettings } from "../shared/settings";

export const SETTINGS_SCREEN_ID = "codex-host";

export function CodexHostSettingsScreen({ theme, host }: PluginSurfaceProps) {
  const settings = useSettings(codexHostSettings);
  const hosts = useHosts();

  if (settings.status === "loading") return null;
  if (settings.status !== "ready") {
    return <Text style={{ color: theme.colors.statusDanger }}>Could not read the setting: {String(settings.error)}</Text>;
  }

  const chosen = settings.values.serverId;
  const options = [
    { label: `This host (${host.label})`, value: "" },
    ...hosts
      .filter((candidate) => candidate.serverId !== host.id)
      .map((candidate) => ({ label: candidate.label, value: candidate.serverId })),
  ];
  // A host that was chosen and later removed from the app still shows, so the choice stays visible.
  if (chosen && !options.some((option) => option.value === chosen)) {
    options.push({ label: `Removed host (${chosen})`, value: chosen });
  }

  return (
    <SettingsSection title="Codex">
      <SettingsCard>
        <SettingsSelect
          label="Codex runs on"
          hint={`Chats on ${host.label} are summarised by Codex on this host. If it is offline or has no Codex, the summary fails rather than going anywhere else.`}
          value={chosen}
          options={options}
          disabled={settings.saving}
          onValueChange={(serverId) => void settings.save({ ...settings.values, serverId }, settings.revision)}
        />
        {settings.saveError ? <SettingsRow label="Not saved" error={String(settings.saveError)} /> : null}
      </SettingsCard>
    </SettingsSection>
  );
}
