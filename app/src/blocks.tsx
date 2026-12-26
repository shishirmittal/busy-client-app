// Shared blocks from the rulebook: teal header, shop-work tile, white card, list row, chip.
import React from "react";
import { Pressable, ScrollView, Text, View, type ViewStyle } from "react-native";
import { IconBack } from "./icons";
import { useBack, useBarSpace } from "./nav";
import { c, font, type Lang } from "./theme";

// The teal top: ONE height on every page (Shishir, 26 Dec 2026), so moving between pages never shifts anything.
// Two parts, always: the title (back arrow, small line, name) and one line under it: a search box, tabs, the main amount or a short text.
// Anything more belongs below the teal. Text here does not grow with the phone's font size, or it would be cut.
const LINE_H = 46;
export function Header({ label, title, sub, lang, right, onBack, children }: { label: string; title: string; sub?: string; lang: Lang; right?: React.ReactNode; onBack?: () => void; children?: React.ReactNode }) {
  useBack(!!onBack, () => onBack?.());   // the phone's back button does the same as the arrow
  const small = children && sub && sub.trim() ? sub : null;
  return (
    <View style={{ backgroundColor: c.teal, paddingHorizontal: 16, paddingTop: 14, height: 14 + 44 + 12 + LINE_H + 16, overflow: "hidden" }}>
      <View style={{ height: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>
        {onBack ? <Pressable accessibilityLabel="Back" onPress={onBack} hitSlop={8} style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 12, backgroundColor: c.onTeal, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.8 : 1 })}><IconBack /></Pressable> : null}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text allowFontScaling={false} numberOfLines={1} style={small ? { fontSize: 12, lineHeight: 17, color: c.tealPale, fontFamily: font(lang) } : { fontSize: 10, lineHeight: 17, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.orangeOnTeal, fontFamily: font(lang, 800) }}>{small ?? label}</Text>
          <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 19, lineHeight: 27, color: c.white, fontFamily: font(lang, 800) }}>{title}</Text>
        </View>
        {right}
      </View>
      <View style={{ height: LINE_H, marginTop: 12, justifyContent: "center" }}>
        {children ?? (sub ? <Text allowFontScaling={false} numberOfLines={2} style={{ fontSize: 14, lineHeight: 20, color: c.tealPale, fontFamily: font(lang) }}>{sub}</Text> : null)}
      </View>
    </View>
  );
}
// The main amount of a page, for the line in the teal top.
export function TopAmount({ value, note, lang, right }: { value: string; note?: string; lang: Lang; right?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <Text allowFontScaling={false} numberOfLines={1} style={{ fontSize: 32, lineHeight: 42, color: c.white, fontFamily: font("en", 900) }}>{value}</Text>
      {note ? <Text allowFontScaling={false} numberOfLines={2} style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 17, color: c.tealPale, fontFamily: font(lang) }}>{note}</Text> : <View style={{ flex: 1 }} />}
      {right}
    </View>
  );
}
// Tabs or buttons that sit just below the teal.
export function UnderTop({ children }: { children: React.ReactNode }) { return <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 2 }}>{children}</View>; }
export function Tile({ title, sub, icon, tone, onPress, lang }: { title: string; sub: string; icon: React.ReactNode; tone: "teal" | "orange" | "white"; onPress?: () => void; lang: Lang }) {
  const bg = tone === "teal" ? c.teal : tone === "orange" ? c.deepOrange : c.white;
  const fg = tone === "white" ? c.ink : c.white;
  const subC = tone === "white" ? c.muted : tone === "teal" ? c.tealPale : c.white;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, backgroundColor: bg, borderRadius: 14, padding: 14, minHeight: tone === "white" ? 64 : 108, borderWidth: tone === "white" ? 1 : 0, borderColor: c.border, opacity: pressed ? 0.85 : 1, gap: 6 })}>
      {icon}
      <Text style={{ color: fg, fontSize: tone === "white" ? 14 : 15, fontFamily: font(lang, 800) }}>{title}</Text>
      <Text style={{ color: subC, fontSize: 12, lineHeight: 16, fontFamily: font(lang) }}>{sub}</Text>
    </Pressable>
  );
}
export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[{ marginHorizontal: 16, marginTop: 12, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 14, overflow: "hidden" }, style]}>{children}</View>;
}
export function CardHead({ title, right, lang, onRight }: { title: string; right?: string; lang: Lang; onRight?: () => void }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 14, paddingTop: 14, paddingBottom: 8 }}>
      <Text style={{ fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{title}</Text>
      {right ? <Text onPress={onRight} style={{ fontSize: 13, color: c.teal, fontFamily: font(lang, 800) }}>{right}</Text> : null}
    </View>
  );
}
export function Chip({ text, tone, lang }: { text: string; tone: "warn" | "orange" | "teal" | "grey"; lang: Lang }) {
  const m = { warn: [c.warn, c.warnSoft], orange: ["#8A4708", c.orangeSoft], teal: [c.teal, c.tealSoft], grey: ["#4F5C58", c.hairline] }[tone];
  return <View style={{ backgroundColor: m[1], paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}><Text style={{ fontSize: 11, lineHeight: 15, color: m[0], fontFamily: font(lang, 800) }}>{text}</Text></View>;
}
export function Row({ title, sub, right, left, tag, onPress, lang }: { title: string; sub?: string; right?: React.ReactNode; left?: React.ReactNode; tag?: React.ReactNode; onPress?: () => void; lang: Lang }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.hairline, backgroundColor: pressed ? c.page : c.white })}>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={{ fontSize: 14, color: c.ink, fontFamily: font(lang, 700) }}>{title}</Text>
        {tag ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
            {tag}{sub ? <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: c.muted, fontFamily: font(lang) }}>{sub}</Text> : null}
          </View>
        ) : sub ? <Text style={{ fontSize: 12, color: c.muted, marginTop: 1, fontFamily: font(lang) }}>{sub}</Text> : null}
      </View>
      {right}
    </Pressable>
  );
}
export function SectionTitle({ text, lang }: { text: string; lang: Lang }) {
  return <Text style={{ marginHorizontal: 16, marginTop: 18, fontSize: 15, color: c.ink, fontFamily: font(lang, 800) }}>{text}</Text>;
}
export function Avatar({ name, tone = "orange" }: { name: string; tone?: "orange" | "teal" }) {
  const i = name.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <View style={{ width: 40, height: 40, borderRadius: 999, backgroundColor: tone === "orange" ? c.deepOrange : c.teal, alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: c.white, fontSize: 13, fontFamily: font("en", 800) }}>{i}</Text>
    </View>
  );
}

// A scrolling page that always leaves room for the floating bar and the phone's own buttons.
// `top` (the teal top) stays in place while the page scrolls under it.
export function PageScroll({ children, contentStyle, top, ...rest }: React.ComponentProps<typeof ScrollView> & { contentStyle?: ViewStyle; top?: React.ReactNode }) {
  const pb = useBarSpace();
  const page = <ScrollView {...rest} contentContainerStyle={[{ paddingBottom: pb }, contentStyle]}>{children}</ScrollView>;
  return top ? <View style={{ flex: 1, backgroundColor: c.page }}>{top}{page}</View> : page;
}
