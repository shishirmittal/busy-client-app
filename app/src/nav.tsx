// Floating teal bottom bar (rulebook): 5 items, active = white + orange dot.
import React from "react";
import { Pressable, Text, View } from "react-native";
import { IconBox, IconHome, IconMenu, IconPhone, IconUser } from "./icons";
import { c, font, type Lang } from "./theme";

export type Tab = "home" | "customers" | "followups" | "orders" | "more";
const LABELS: Record<Lang, Record<Tab, string>> = {
  en: { home: "Home", customers: "Customers", followups: "Follow-ups", orders: "Orders", more: "More" },
  hi: { home: "होम", customers: "ग्राहक", followups: "फॉलो-अप", orders: "ऑर्डर", more: "और" },
};
const ICON = { home: IconHome, customers: IconUser, followups: IconPhone, orders: IconBox, more: IconMenu };

export function BottomBar({ tab, onTab, lang }: { tab: Tab; onTab: (t: Tab) => void; lang: Lang }) {
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 16, right: 16, bottom: 16 }}>
      <View style={{ height: 64, borderRadius: 20, backgroundColor: c.teal, flexDirection: "row", alignItems: "center", elevation: 10, shadowColor: c.teal, shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }}>
        {(Object.keys(ICON) as Tab[]).map((k) => {
          const on = k === tab; const Ic = ICON[k];
          return (
            <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onTab(k)} style={{ flex: 1, alignItems: "center", gap: 3 }}>
              <Ic color={on ? c.white : c.tealTint} />
              <Text style={{ fontSize: lang === "hi" ? 12 : 11, color: on ? c.white : c.tealTint, fontFamily: font(lang, 700) }}>{LABELS[lang][k]}</Text>
              <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: on ? c.orange : "transparent" }} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
