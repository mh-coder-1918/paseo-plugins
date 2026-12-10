import {
  type PluginButtonContentProps,
  useAgent,
  useHosts,
  useSettings,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { copyText, Markdown, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { type ComponentType, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { codexHostSettings } from "../shared/settings";
import type { SummaryState, SummaryStore } from "./summariser";

type Palette = PluginButtonContentProps["theme"]["colors"];

/**
 * The chat on screen in this workspace: the focused tab when it is a chat, else the chat shown in
 * the focused pane, else the first open chat.
 */
function useChatOnScreen(workspaceId: string): string | null {
  return useWorkspaceLayout(workspaceId, (state) => {
    const agentOf = (tabId: string | null) => {
      const tab = state.tabs.find((candidate) => candidate.id === tabId);
      return tab?.panelId === "paseo/agent" ? String(tab.params.agentId) : null;
    };
    const focusedPane = state.panes.find((pane) => pane.id === state.focusedPaneId);
    return (
      agentOf(state.focusedTabId) ??
      agentOf(focusedPane?.activeTabId ?? null) ??
      agentOf(state.tabs.find((tab) => tab.panelId === "paseo/agent")?.id ?? null)
    );
  });
}

function useSummary(store: SummaryStore, agentId: string | null): SummaryState | null {
  const read = () => (agentId ? store.get(agentId) : null);
  const [state, setState] = useState(read);
  useEffect(() => {
    setState(read());
    return store.subscribe(() => setState(read()));
  }, [store, agentId]);
  return state;
}

function clock(at: number): string {
  const time = new Date(at);
  return `${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
}

function Button({
  label,
  palette,
  primary = false,
  disabled = false,
  onPress,
}: {
  label: string;
  palette: Palette;
  primary?: boolean;
  disabled?: boolean;
  onPress(): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        height: 30,
        justifyContent: "center",
        paddingHorizontal: 12,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: primary ? palette.accent : palette.border,
        backgroundColor: primary ? palette.accent : palette.surface2,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text
        style={{ color: primary ? palette.accentForeground : palette.foreground, fontSize: 13, fontWeight: "500" }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** One popover component per store, so the host keeps the same reference across updates. */
export function createSummaryPopover(store: SummaryStore): ComponentType<PluginButtonContentProps> {
  return function SummaryPopover({ theme, layout, host, workspaceId }: PluginButtonContentProps) {
    const palette = theme.colors;
    const toast = useToast();
    const hosts = useHosts();
    const settings = useSettings(codexHostSettings);
    const agentId = useChatOnScreen(workspaceId);
    const title = useAgent(agentId ?? "", (agent) => agent.title);
    const lastActivityAt = useAgent(agentId ?? "", (agent) => agent.lastActivityAt);
    const state = useSummary(store, agentId);

    const summary = state?.summary ?? null;
    const running = state?.running ?? null;
    const movedOn =
      summary !== null && lastActivityAt !== null && Date.parse(lastActivityAt) > summary.at + 5_000;

    const summarise = () => {
      if (!agentId || settings.status !== "ready") return;
      void store.summarise({ agentId, workspaceId, host, hosts, codexServerId: settings.values.serverId });
    };
    const copy = async () => {
      if (!summary) return;
      try {
        await copyText(summary.text);
        toast.show("Summary copied", { variant: "success" });
      } catch {
        toast.error("Could not copy. Select the text instead.");
      }
    };

    const muted = { color: palette.foregroundMuted, fontSize: 12 };

    return (
      <View style={{ flex: 1, minHeight: 0, width: layout.compact ? undefined : 400, backgroundColor: palette.surface0 }}>
        <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8, gap: 2 }}>
          <Text style={{ color: palette.foreground, fontSize: 14, fontWeight: "600" }}>Chat summary</Text>
          {title ? (
            <Text numberOfLines={1} style={muted}>
              {title}
            </Text>
          ) : null}
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 10, gap: 8 }}>
          {!agentId ? (
            <Text style={muted}>Open a chat in this workspace to summarise it.</Text>
          ) : summary ? (
            <Markdown>{summary.text}</Markdown>
          ) : running ? null : (
            <Text style={muted}>
              No summary yet. Press Summarise and Codex reads this chat once. Nothing runs until you press it.
            </Text>
          )}
          {running ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 }}>
              <ActivityIndicator size="small" color={palette.foregroundMuted} />
              <Text style={muted}>{running}</Text>
            </View>
          ) : null}
          {settings.status === "invalid" || settings.status === "error" ? (
            <Text selectable style={{ color: palette.statusDanger, fontSize: 12 }}>
              {`Could not read the "Codex runs on" setting: ${String(settings.error)}`}
            </Text>
          ) : null}
          {state?.error ? (
            <Text selectable style={{ color: palette.statusDanger, fontSize: 12 }}>
              {state.error}
            </Text>
          ) : null}
        </ScrollView>

        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: palette.border,
            paddingHorizontal: 14,
            paddingVertical: 10,
            gap: 8,
          }}
        >
          {summary ? (
            <Text style={muted}>
              {`${clock(summary.at)} · ${summary.messages} messages${summary.truncated ? " (latest part)" : ""} · ${summary.model} on ${summary.ranOn}`}
              {movedOn ? " · the chat has moved on since" : ""}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
            {summary ? <Button label="Copy" palette={palette} onPress={() => void copy()} /> : null}
            <Button
              label={summary ? "Summarise again" : "Summarise"}
              palette={palette}
              primary
              disabled={!agentId || running !== null || settings.status !== "ready"}
              onPress={summarise}
            />
          </View>
        </View>
      </View>
    );
  };
}
