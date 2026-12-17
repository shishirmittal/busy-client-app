import React from "react";
import { Pressable, Text, View, type ViewStyle } from "react-native";
import { c, font, type Lang } from "./theme";

export function LangButton({ lang, onToggle }: { lang: Lang; onToggle: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={lang === "en" ? "Switch to Hindi" : "Switch to English"} onPress={onToggle}
      style={{ height: 32, minWidth: 40, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: c.onTealBorder, backgroundColor: c.onTeal, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: c.white, fontSize: 13, fontFamily: font(lang === "en" ? "hi" : "en", 700) }}>{lang === "en" ? "हि" : "EN"}</Text>
    </Pressable>
  );
}

export function TopRow({ title, lang, onToggle }: { title: string; lang: Lang; onToggle: () => void }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: c.onTeal, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 16, height: 16, borderRadius: 4, borderWidth: 2, borderColor: c.white }} />
      </View>
      <Text numberOfLines={1} style={{ flex: 1, color: c.tealPale, fontSize: 13, fontFamily: font(lang, 700) }}>{title}</Text>
      <LangButton lang={lang} onToggle={onToggle} />
    </View>
  );
}

export function Label({ children, lang, color = c.orangeOnTeal }: { children: string; lang: Lang; color?: string }) {
  return <Text style={{ fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color, fontFamily: font(lang, 800) }}>{children}</Text>;
}

export function MainButton({ text, onPress, lang, busy, style }: { text: string; onPress: () => void; lang: Lang; busy?: boolean; style?: ViewStyle }) {
  return (
    <Pressable accessibilityRole="button" disabled={busy} onPress={onPress}
      style={({ pressed }) => [{ height: 52, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : pressed ? 0.85 : 1 }, style]}>
      <Text style={{ color: c.white, fontSize: 16, fontFamily: font(lang, 800) }}>{busy ? "…" : text}</Text>
    </Pressable>
  );
}

export function ErrorLine({ text, lang }: { text: string | null; lang: Lang }) {
  if (!text) return null;
  return (
    <View style={{ marginTop: 12, backgroundColor: c.warnSoft, borderRadius: 12, padding: 12 }}>
      <Text style={{ color: c.warn, fontSize: 14, fontFamily: font(lang, 700) }}>{text}</Text>
    </View>
  );
}
