import type { PluginTheme } from "@getpaseo/plugin";
import { Icon } from "@getpaseo/plugin/client/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

/**
 * A text field that keeps its own text while focused, so a list typed as "a, " or a trailing
 * blank line is not normalised away under the cursor. Every keystroke still reaches `onChange`.
 */
export function Field({
  theme,
  label,
  value,
  onChange,
  multiline = false,
  placeholder,
  mono = false,
}: {
  theme: PluginTheme;
  label: string;
  value: string;
  onChange: (text: string) => void;
  multiline?: boolean;
  placeholder?: string;
  mono?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(value);
  }, [value]);
  const c = theme.colors;
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ color: c.foregroundMuted, fontSize: 12 }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={draft}
        placeholder={placeholder}
        placeholderTextColor={c.foregroundMuted}
        multiline={multiline}
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
          setDraft(value);
        }}
        onChangeText={(text) => {
          setDraft(text);
          onChange(text);
        }}
        style={{
          color: c.foreground,
          backgroundColor: c.surface1,
          borderColor: c.border,
          borderWidth: 1,
          borderRadius: 6,
          paddingHorizontal: 10,
          paddingVertical: 8,
          minHeight: multiline ? 72 : undefined,
          textAlignVertical: multiline ? "top" : "center",
          fontFamily: mono ? "monospace" : undefined,
          fontSize: 14,
        }}
      />
    </View>
  );
}

export function Button({
  theme,
  label,
  icon,
  onPress,
  primary = false,
  danger = false,
  disabled = false,
}: {
  theme: PluginTheme;
  label: string;
  icon?: string;
  onPress: () => void;
  primary?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  const c = theme.colors;
  const fg = primary ? c.accentForeground : danger ? c.statusDanger : c.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 6,
        borderWidth: primary ? 0 : 1,
        borderColor: c.border,
        backgroundColor: primary ? c.accent : pressed ? c.surface2 : c.surface1,
        opacity: disabled ? 0.5 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={14} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({
  theme,
  label,
  icon,
  onPress,
  disabled = false,
}: {
  theme: PluginTheme;
  label: string;
  icon: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={{ padding: 4, opacity: disabled ? 0.3 : 1 }}
    >
      <Icon name={icon} size={16} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

export function Section({ theme, title, children }: { theme: PluginTheme; title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12, fontWeight: "600", letterSpacing: 0.5 }}>
        {title.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

export function Chip({ theme, label, tone }: { theme: PluginTheme; label: string; tone?: string }) {
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: tone ?? theme.colors.border,
      }}
    >
      <Text style={{ color: tone ?? theme.colors.foregroundMuted, fontSize: 11 }}>{label}</Text>
    </View>
  );
}
