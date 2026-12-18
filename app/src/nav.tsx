// Floating teal bottom bar (rulebook): 5 equal items; the active one has a soft pill behind its icon.
// It sits above the phone's own buttons or gesture bar (safe-area inset), on every Android phone.
import React from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconDoc, IconHome, IconMenu, IconPhone, IconUser } from "./icons";
import { c, font, type Lang } from "./theme";

export type Tab = "home" | "customers" | "followups" | "orders" | "more";
const LABELS: Record<Lang, Record<Tab, string>> = {
  en: { home: "Home", customers: "Customers", followups: "Follow-ups", orders: "Quotes", more: "More" },
  hi: { home: "होम", customers: "ग्राहक", followups: "फॉलो-अप", orders: "कोटेशन", more: "और" },
};
const ICON = { home: IconHome, customers: IconUser, followups: IconPhone, orders: IconDoc, more: IconMenu };
const BAR_H = 66, GAP = 12;

// Space a scrolling page must leave at its end so nothing hides behind the bar.
export function useBarSpace() {
  const { bottom } = useSafeAreaInsets();
  return BAR_H + GAP + bottom + 20;
}

export function BottomBar({ tab, onTab, lang }: { tab: Tab; onTab: (t: Tab) => void; lang: Lang }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <>
      {/* calm strip behind the phone's own buttons, so page text doesn't show through them */}
      {bottom > 0 ? <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: bottom, backgroundColor: c.page, opacity: 0.96 }} /> : null}
      <View pointerEvents="box-none" style={{ position: "absolute", left: 12, right: 12, bottom: GAP + bottom }}>
        <View style={{ height: BAR_H, borderRadius: 22, backgroundColor: c.teal, flexDirection: "row", alignItems: "stretch", paddingHorizontal: 4, elevation: 10, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }}>
          {(Object.keys(ICON) as Tab[]).map((k) => {
            const on = k === tab; const Ic = ICON[k];
            return (
              <Pressable key={k} accessibilityRole="tab" accessibilityLabel={LABELS[lang][k]} accessibilityState={{ selected: on }} onPress={() => onTab(k)}
                style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 4 }}>
                <View style={{ width: 48, height: 28, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: on ? "rgba(255,255,255,0.16)" : "transparent" }}>
                  <Ic color={on ? c.white : c.tealTint} size={20} />
                </View>
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}
                  style={{ fontSize: lang === "hi" ? 11.5 : 11, lineHeight: 14, color: on ? c.white : c.tealTint, fontFamily: font(lang, on ? 800 : 700), textAlign: "center", width: "100%" }}>{LABELS[lang][k]}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </>
  );
}
