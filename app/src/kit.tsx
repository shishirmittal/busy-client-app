// Small parts used by the shop screens: search box on teal, segmented control, buttons, empty/loading.
import React from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View, type ViewStyle } from "react-native";
import { IconSearch, IconX } from "./icons";
import { c, font, type Lang } from "./theme";

export function SearchBox({ value, onChange, placeholder, lang, autoFocus, onSubmit }: { value: string; onChange: (s: string) => void; placeholder: string; lang: Lang; autoFocus?: boolean; onSubmit?: () => void }) {
  return (
    <View style={{ marginTop: 14, height: 46, borderRadius: 12, backgroundColor: c.white, flexDirection: "row", alignItems: "center", paddingLeft: 12, gap: 8 }}>
      <IconSearch color={c.muted} size={18} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={c.muted} autoFocus={autoFocus} autoCorrect={false} autoCapitalize="none" returnKeyType="search" onSubmitEditing={onSubmit}
        style={{ flex: 1, height: 46, fontSize: 15, color: c.ink, fontFamily: font(lang, 700), outlineWidth: 0 }} />
      {value ? <Pressable accessibilityLabel="Clear" onPress={() => onChange("")} style={{ width: 44, height: 46, alignItems: "center", justifyContent: "center" }}><IconX color={c.muted} size={18} /></Pressable> : null}
    </View>
  );
}

// Segmented control on teal (header) or on page.
export function Seg<K extends string>({ items, value, onChange, lang, onTeal = true }: { items: [K, string][]; value: K; onChange: (k: K) => void; lang: Lang; onTeal?: boolean }) {
  return (
    <View style={{ flexDirection: "row", marginTop: 12, padding: 3, borderRadius: 12, backgroundColor: onTeal ? "rgba(255,255,255,0.12)" : c.hairline }}>
      {items.map(([k, label]) => {
        const on = k === value;
        return (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(k)}
            style={{ flex: 1, height: 36, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: on ? (onTeal ? c.white : c.teal) : "transparent" }}>
            <Text numberOfLines={1} style={{ fontSize: 13, color: on ? (onTeal ? c.teal : c.white) : onTeal ? c.tealPale : c.muted, fontFamily: font(lang, 800) }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Btn({ text, onPress, tone = "orange", icon, lang, style, disabled, busy }: { text: string; onPress: () => void; tone?: "orange" | "teal" | "line" | "onTeal"; icon?: React.ReactNode; lang: Lang; style?: ViewStyle; disabled?: boolean; busy?: boolean }) {
  const bg = tone === "orange" ? c.deepOrange : tone === "teal" ? c.teal : tone === "onTeal" ? c.onTeal : c.white;
  const fg = tone === "line" ? c.teal : c.white;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled || busy}
      style={({ pressed }) => [{ minHeight: 46, borderRadius: 12, paddingHorizontal: 14, backgroundColor: bg, borderWidth: tone === "line" ? 1 : tone === "onTeal" ? 1 : 0, borderColor: tone === "line" ? c.borderTeal : c.onTealBorder, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, style]}>
      {busy ? <ActivityIndicator color={fg} /> : icon}
      <Text numberOfLines={1} style={{ fontSize: 14, color: fg, fontFamily: font(lang, 800) }}>{text}</Text>
    </Pressable>
  );
}

export function Loading() {
  return <View style={{ padding: 40, alignItems: "center" }}><ActivityIndicator color={c.teal} /></View>;
}
export function Empty({ title, sub, lang, action }: { title: string; sub?: string; lang: Lang; action?: React.ReactNode }) {
  return (
    <View style={{ marginHorizontal: 16, marginTop: 24, padding: 20, borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.white, alignItems: "center", gap: 6 }}>
      <Text style={{ fontSize: 15, color: c.ink, textAlign: "center", fontFamily: font(lang, 800) }}>{title}</Text>
      {sub ? <Text style={{ fontSize: 13, color: c.muted, textAlign: "center", lineHeight: 19, fontFamily: font(lang) }}>{sub}</Text> : null}
      {action ? <View style={{ marginTop: 8, alignSelf: "stretch" }}>{action}</View> : null}
    </View>
  );
}

// Small round action button (call / WhatsApp) at the end of a row.
export function RoundBtn({ icon, onPress, label, tone = "orange" }: { icon: React.ReactNode; onPress: () => void; label: string; tone?: "orange" | "teal" }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 12, backgroundColor: tone === "orange" ? c.deepOrange : c.teal, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>{icon}</Pressable>
  );
}

// Choice chips that wrap (outcome, next date).
export function Chips<K extends string>({ items, value, onChange, lang }: { items: [K, string][]; value: K | null; onChange: (k: K) => void; lang: Lang }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map(([k, label]) => {
        const on = k === value;
        return (
          <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => onChange(k)}
            style={{ minHeight: 38, paddingHorizontal: 12, borderRadius: 999, justifyContent: "center", backgroundColor: on ? c.teal : c.white, borderWidth: 1, borderColor: on ? c.teal : c.borderTeal }}>
            <Text style={{ fontSize: 13, color: on ? c.white : c.ink, fontFamily: font(lang, 700) }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Money({ value, lang, size = 14, color }: { value: number; lang: Lang; size?: number; color?: string }) {
  void lang;
  const v = Math.abs(value).toLocaleString("en-IN", { maximumFractionDigits: 0 });
  return <Text style={{ fontSize: size, color: color ?? (value < 0 ? c.good : c.ink), fontFamily: font("en", 800) }}>{value < 0 ? `₹${v} Cr` : `₹${v}`}</Text>;
}
