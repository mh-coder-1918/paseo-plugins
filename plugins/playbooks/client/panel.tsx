import type { PluginTheme } from "@getpaseo/plugin";
import {
  PluginFileConflictError,
  type PluginFilePanelProps,
  usePaseo,
  useFileText,
} from "@getpaseo/plugin/client";
import { copyText, Loading, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  isPlaybookRoot,
  type Playbook,
  readPlaybook,
  runPrompt,
  STEP_KIND_HINTS,
  STEP_KINDS,
  type StepKind,
} from "../shared/playbook";
import {
  appendItem,
  moveItem,
  NEW_PLAYBOOK,
  parse,
  type PlaybookDoc,
  print,
  removeItem,
  renameStep,
  setLines,
  setText,
} from "./doc";
import { Button, Chip, Field, IconButton, Section } from "./fields";

type Mode = "view" | "edit" | "yaml";

const KIND_ICONS: Record<StepKind, string> = {
  agent: "Bot",
  skill: "Sparkles",
  script: "SquareTerminal",
  manual: "Hand",
  check: "CircleCheck",
};

export function PlaybookPanel({ theme, layout, file, tab, workspaceId, navigation }: PluginFilePanelProps) {
  const c = theme.colors;
  const disk = useFileText(file);
  const paseo = usePaseo();
  const toast = useToast();

  const [saved, setSaved] = useState<string | null>(null);
  const [text, setTextState] = useState<string>("");
  const [mode, setMode] = useState<Mode>("view");
  const [diskChanged, setDiskChanged] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);

  const dirty = saved !== null && text !== saved;

  // Follow the file on disk; an edit in progress is never replaced without asking.
  useEffect(() => {
    if (disk.status !== "ready") return;
    if (saved === null || !dirty) {
      setSaved(disk.text);
      setTextState(disk.text);
      setDiskChanged(false);
    } else if (disk.text !== saved) {
      setDiskChanged(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disk.status === "ready" ? disk.text : null]);

  useEffect(() => {
    tab.setModified(dirty);
  }, [dirty, tab]);

  const parsed = useMemo(() => parse(text), [text]);
  const root = useMemo(() => (parsed.error ? null : parsed.doc.toJS()), [parsed]);
  const isPlaybook = isPlaybookRoot(root);
  const { playbook, problems } = useMemo(() => readPlaybook(root), [root]);

  // A file that is not a playbook only gets the YAML editor.
  useEffect(() => {
    if (saved !== null && !isPlaybook && !parsed.error && mode !== "yaml") setMode("yaml");
  }, [saved, isPlaybook, parsed.error, mode]);

  const edit = useCallback(
    (change: (doc: PlaybookDoc) => void) => {
      const { doc, error } = parse(text);
      if (error) return;
      change(doc);
      setTextState(print(doc));
    },
    [text],
  );

  const save = useCallback(
    async (force = false) => {
      setBusy(true);
      try {
        await file.writeText(text, { force });
        setSaved(text);
        setDiskChanged(false);
        setConflict(false);
      } catch (error) {
        if (error instanceof PluginFileConflictError) setConflict(true);
        else toast.show(`Could not save: ${(error as Error).message}`, { variant: "error" });
      } finally {
        setBusy(false);
      }
    },
    [file, text, toast],
  );

  const reload = useCallback(() => {
    if (disk.status !== "ready") return;
    setSaved(disk.text);
    setTextState(disk.text);
    setDiskChanged(false);
    setConflict(false);
  }, [disk]);

  const prompt = runPrompt(file.path, playbook.title || file.name);

  const run = useCallback(async () => {
    setBusy(true);
    try {
      const agent = await paseo.workspaces.ref(workspaceId).agents.create({
        config: { provider: "claude" },
        title: `Playbook: ${playbook.title || file.name}`,
        prompt,
      });
      toast.show("Started a run in a new agent", { variant: "success" });
      navigation?.openAgent({ agentId: agent.id });
    } catch (error) {
      await copyText(prompt).catch(() => undefined);
      toast.show(`Could not start an agent (${(error as Error).message}). The run prompt is on your clipboard.`, {
        variant: "warning",
      });
    } finally {
      setBusy(false);
    }
  }, [paseo, workspaceId, playbook.title, file.name, prompt, toast, navigation]);

  if (disk.status === "loading" && saved === null) return <Loading />;
  if (disk.status === "error" && saved === null) {
    return (
      <View style={{ flex: 1, padding: 24, backgroundColor: c.surface0 }}>
        <Text style={{ color: c.statusDanger }}>{disk.error.message}</Text>
      </View>
    );
  }

  const pad = layout.compact ? 12 : 20;
  const modes: { id: Mode; label: string }[] = isPlaybook
    ? [
        { id: "view", label: "Playbook" },
        { id: "edit", label: "Edit" },
        { id: "yaml", label: "YAML" },
      ]
    : [{ id: "yaml", label: "YAML" }];

  return (
    <View style={{ flex: 1, backgroundColor: c.surface0 }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: pad,
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: c.border,
        }}
      >
        <View style={{ flexDirection: "row", borderRadius: 6, borderWidth: 1, borderColor: c.border, overflow: "hidden" }}>
          {modes.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Show ${item.label}`}
              accessibilityState={{ selected: mode === item.id }}
              onPress={() => setMode(item.id)}
              style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: mode === item.id ? c.surface2 : c.surface1 }}
            >
              <Text style={{ color: mode === item.id ? c.foreground : c.foregroundMuted, fontSize: 13 }}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ flex: 1 }} />
        {dirty ? (
          <>
            <Button theme={theme} label="Revert" icon="Undo2" onPress={reload} disabled={busy} />
            <Button theme={theme} label="Save" icon="Save" primary onPress={() => void save()} disabled={busy || !!parsed.error} />
          </>
        ) : null}
        {isPlaybook ? (
          <>
            <Button
              theme={theme}
              label="Copy prompt"
              icon="Copy"
              onPress={() => void copyText(prompt).then(() => toast.show("Run prompt copied"))}
            />
            <Button theme={theme} label={dirty ? "Save to run" : "Run"} icon="Play" primary={!dirty} onPress={() => void run()} disabled={busy || dirty} />
          </>
        ) : null}
      </View>

      {conflict || diskChanged ? (
        <Banner theme={theme} tone={c.statusWarning}>
          <Text style={{ color: c.foreground, flex: 1 }}>
            {conflict ? "The file changed on disk since you opened it." : "The file changed on disk while you were editing."}
          </Text>
          <Button theme={theme} label="Load theirs" onPress={reload} />
          <Button theme={theme} label="Keep mine" danger onPress={() => void save(true)} />
        </Banner>
      ) : null}

      <ScrollView contentContainerStyle={{ padding: pad, gap: 20, paddingBottom: 64 }} keyboardShouldPersistTaps="handled">
        {parsed.error && mode !== "yaml" ? (
          <Banner theme={theme} tone={c.statusDanger}>
            <Text style={{ color: c.foreground, flex: 1 }}>The YAML does not parse: {parsed.error}</Text>
            <Button theme={theme} label="Fix in YAML" onPress={() => setMode("yaml")} />
          </Banner>
        ) : null}

        {mode === "view" && isPlaybook ? <PlaybookView theme={theme} playbook={playbook} problems={problems} /> : null}
        {mode === "edit" && isPlaybook && !parsed.error ? <PlaybookEditor theme={theme} playbook={playbook} edit={edit} /> : null}
        {mode === "yaml" ? (
          <View style={{ gap: 10 }}>
            {!isPlaybook && !parsed.error ? (
              <Banner theme={theme} tone={c.border}>
                <Text style={{ color: c.foregroundMuted, flex: 1 }}>
                  Not a playbook: a playbook file starts with `playbook: 1`. Use Open with… to switch back to the built-in viewer.
                </Text>
                {text.trim() === "" ? <Button theme={theme} label="Start a playbook" onPress={() => setTextState(NEW_PLAYBOOK)} /> : null}
              </Banner>
            ) : null}
            {parsed.error ? <Text style={{ color: c.statusDanger }}>{parsed.error}</Text> : null}
            <Field theme={theme} label={file.name} value={text} onChange={setTextState} multiline mono />
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function Banner({ theme, tone, children }: { theme: PluginTheme; tone: string; children: React.ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
        margin: 12,
        padding: 10,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: tone,
        backgroundColor: theme.colors.surface1,
      }}
    >
      {children}
    </View>
  );
}

function PlaybookView({ theme, playbook, problems }: { theme: PluginTheme; playbook: Playbook; problems: string[] }) {
  const c = theme.colors;
  const body = { color: c.foreground, fontSize: 14, lineHeight: 20 } as const;
  const muted = { color: c.foregroundMuted, fontSize: 13, lineHeight: 18 } as const;
  return (
    <>
      <View style={{ gap: 6 }}>
        <Text style={{ color: c.foreground, fontSize: 22, fontWeight: "600" }}>{playbook.title || "Untitled playbook"}</Text>
        {playbook.summary ? <Text style={body}>{playbook.summary}</Text> : null}
        {playbook.when ? <Text style={muted}>Use when: {playbook.when}</Text> : null}
      </View>

      {problems.length ? (
        <View style={{ gap: 4 }}>
          {problems.map((problem) => (
            <Text key={problem} style={{ color: c.statusWarning, fontSize: 13 }}>
              • {problem}
            </Text>
          ))}
        </View>
      ) : null}

      {playbook.inputs?.length ? (
        <Section theme={theme} title="Inputs">
          {playbook.inputs.map((input, index) => (
            <Text key={`${input.name}-${index}`} style={body}>
              <Text style={{ fontFamily: "monospace", color: c.accent }}>{input.name}</Text>
              {input.description ? <Text style={muted}>  {input.description}</Text> : null}
            </Text>
          ))}
        </Section>
      ) : null}

      <Section theme={theme} title={`Steps (${playbook.steps.length})`}>
        {playbook.steps.map((step, index) => {
          const kind = step.kind ?? "agent";
          return (
            <View key={`${step.id}-${index}`} style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ alignItems: "center" }}>
                <View
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: 13,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: c.accent,
                  }}
                >
                  <Text style={{ color: c.accentForeground, fontSize: 12, fontWeight: "600" }}>{index + 1}</Text>
                </View>
                {index < playbook.steps.length - 1 ? <View style={{ flex: 1, width: 2, marginTop: 4, backgroundColor: c.border }} /> : null}
              </View>
              <View
                style={{
                  flex: 1,
                  gap: 6,
                  padding: 12,
                  marginBottom: 4,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.surface1,
                }}
              >
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: c.foreground, fontSize: 15, fontWeight: "600", flexShrink: 1 }}>{step.title || step.id}</Text>
                  <Chip theme={theme} label={`${kind}`} />
                  <Text style={{ color: c.foregroundMuted, fontSize: 11, fontFamily: "monospace" }}>#{step.id}</Text>
                </View>
                {step.run ? (
                  <Text style={{ color: c.foreground, fontFamily: "monospace", fontSize: 13, backgroundColor: c.surface2, padding: 6, borderRadius: 4 }}>
                    {step.run}
                  </Text>
                ) : null}
                {step.detail ? <Text style={body}>{step.detail.trim()}</Text> : null}
                {step.done_when ? (
                  <Text style={muted}>
                    <Text style={{ color: c.statusSuccess }}>Done when </Text>
                    {step.done_when.trim()}
                  </Text>
                ) : null}
                {step.needs?.length ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                    <Text style={muted}>Needs</Text>
                    {step.needs.map((need) => (
                      <Chip key={need} theme={theme} label={`#${need}`} />
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          );
        })}
      </Section>

      {playbook.guardrails?.length ? (
        <Section theme={theme} title="Guardrails">
          {playbook.guardrails.map((line) => (
            <Text key={line} style={body}>
              <Text style={{ color: c.statusDanger }}>! </Text>
              {line}
            </Text>
          ))}
        </Section>
      ) : null}

      {playbook.outputs?.length ? (
        <Section theme={theme} title="Outputs">
          {playbook.outputs.map((line) => (
            <Text key={line} style={body}>
              → {line}
            </Text>
          ))}
        </Section>
      ) : null}
    </>
  );
}

function PlaybookEditor({
  theme,
  playbook,
  edit,
}: {
  theme: PluginTheme;
  playbook: Playbook;
  edit: (change: (doc: PlaybookDoc) => void) => void;
}) {
  const c = theme.colors;
  const steps = playbook.steps;
  const inputs = playbook.inputs ?? [];
  const card = {
    gap: 10,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface1,
  } as const;

  return (
    <>
      <Section theme={theme} title="About">
        <Field theme={theme} label="Title" value={playbook.title} onChange={(v) => edit((d) => setText(d, ["title"], v))} />
        <Field theme={theme} label="Summary" value={playbook.summary ?? ""} multiline onChange={(v) => edit((d) => setText(d, ["summary"], v))} />
        <Field theme={theme} label="Use when" value={playbook.when ?? ""} onChange={(v) => edit((d) => setText(d, ["when"], v))} />
      </Section>

      <Section theme={theme} title="Inputs">
        {inputs.map((input, index) => (
          <View key={index} style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
            <View style={{ flex: 1 }}>
              <Field theme={theme} label="Name" value={input.name} mono onChange={(v) => edit((d) => setText(d, ["inputs", index, "name"], v))} />
            </View>
            <View style={{ flex: 2 }}>
              <Field
                theme={theme}
                label="Description"
                value={input.description ?? ""}
                onChange={(v) => edit((d) => setText(d, ["inputs", index, "description"], v))}
              />
            </View>
            <IconButton theme={theme} label={`Remove input ${input.name}`} icon="X" onPress={() => edit((d) => removeItem(d, "inputs", index))} />
          </View>
        ))}
        <View style={{ flexDirection: "row" }}>
          <Button theme={theme} label="Add input" icon="Plus" onPress={() => edit((d) => appendItem(d, "inputs", { name: `input-${inputs.length + 1}` }))} />
        </View>
      </Section>

      <Section theme={theme} title="Steps">
        {steps.map((step, index) => (
          <View key={index} style={card}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text style={{ color: c.foreground, fontWeight: "600", flex: 1 }}>
                {index + 1}. {step.title || step.id || "Untitled step"}
              </Text>
              <IconButton theme={theme} label="Move step up" icon="ArrowUp" disabled={index === 0} onPress={() => edit((d) => moveItem(d, "steps", index, -1))} />
              <IconButton
                theme={theme}
                label="Move step down"
                icon="ArrowDown"
                disabled={index === steps.length - 1}
                onPress={() => edit((d) => moveItem(d, "steps", index, 1))}
              />
              <IconButton theme={theme} label="Delete step" icon="Trash2" onPress={() => edit((d) => removeItem(d, "steps", index))} />
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 2 }}>
                <Field theme={theme} label="Title" value={step.title} onChange={(v) => edit((d) => setText(d, ["steps", index, "title"], v))} />
              </View>
              <View style={{ flex: 1 }}>
                <Field theme={theme} label="Id" value={step.id} mono onChange={(v) => edit((d) => renameStep(d, index, step.id, v))} />
              </View>
            </View>
            <View style={{ gap: 4 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>Kind: {STEP_KIND_HINTS[step.kind ?? "agent"]}</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {STEP_KINDS.map((kind) => {
                  const selected = (step.kind ?? "agent") === kind;
                  return (
                    <Button
                      key={kind}
                      theme={theme}
                      label={kind}
                      icon={KIND_ICONS[kind]}
                      primary={selected}
                      onPress={() => edit((d) => setText(d, ["steps", index, "kind"], kind))}
                    />
                  );
                })}
              </View>
            </View>
            <Field
              theme={theme}
              label={step.kind === "skill" ? "Skill name" : step.kind === "script" ? "Command" : "Run (skill name or command, optional)"}
              value={step.run ?? ""}
              mono
              onChange={(v) => edit((d) => setText(d, ["steps", index, "run"], v))}
            />
            <Field theme={theme} label="Detail" value={step.detail ?? ""} multiline onChange={(v) => edit((d) => setText(d, ["steps", index, "detail"], v))} />
            <Field theme={theme} label="Done when" value={step.done_when ?? ""} onChange={(v) => edit((d) => setText(d, ["steps", index, "done_when"], v))} />
            <Field
              theme={theme}
              label="Needs (step ids, comma-separated)"
              value={(step.needs ?? []).join(", ")}
              mono
              onChange={(v) => edit((d) => setLines(d, ["steps", index, "needs"], v.split(","), true))}
            />
          </View>
        ))}
        <View style={{ flexDirection: "row" }}>
          <Button
            theme={theme}
            label="Add step"
            icon="Plus"
            onPress={() =>
              edit((d) =>
                appendItem(d, "steps", {
                  id: `step-${steps.length + 1}`,
                  title: "New step",
                  kind: "agent",
                  ...(steps.length ? { needs: [steps[steps.length - 1].id].filter(Boolean) } : {}),
                }),
              )
            }
          />
        </View>
      </Section>

      <Section theme={theme} title="Guardrails and outputs">
        <Field
          theme={theme}
          label="Guardrails (one per line)"
          value={(playbook.guardrails ?? []).join("\n")}
          multiline
          onChange={(v) => edit((d) => setLines(d, ["guardrails"], v.split("\n")))}
        />
        <Field
          theme={theme}
          label="Outputs (one per line)"
          value={(playbook.outputs ?? []).join("\n")}
          multiline
          onChange={(v) => edit((d) => setLines(d, ["outputs"], v.split("\n")))}
        />
      </Section>
    </>
  );
}
