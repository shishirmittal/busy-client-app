// A small question card over the screen: one title, one line of detail, "no" and "yes". Nothing happens until one is pressed.
import React from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { c, font, type Lang } from "./theme";

export function Ask({ open, lang, title, sub, yes, no, onYes, onNo, busy, error, children }: {
  open: boolean; lang: Lang; title: string; sub?: string; yes: string; no: string; onYes: () => void; onNo: () => void; busy?: boolean; error?: string | null; children?: React.ReactNode;
}) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={() => { if (!busy) onNo(); }}>
      <View style={{ flex: 1, backgroundColor: "rgba(10,20,18,0.5)", justifyContent: "flex-end", padding: 12, paddingBottom: 16 + bottom }}>
        <View accessibilityViewIsModal style={{ backgroundColor: c.white, borderRadius: 22, padding: 18, gap: 12 }}>
          <View style={{ gap: 3 }}>
            <Text style={{ fontSize: 19, color: c.ink, fontFamily: font(lang, 800) }}>{title}</Text>
            {sub ? <Text style={{ fontSize: 14, color: c.muted, fontFamily: font(lang) }}>{sub}</Text> : null}
          </View>
          {children}
          {error ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 13, color: c.warn, fontFamily: font(lang, 700) }}>{error}</Text> : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={onNo}
              style={({ pressed }) => ({ flex: 1, height: 52, borderRadius: 14, borderWidth: 1, borderColor: c.borderTeal, alignItems: "center", justifyContent: "center", opacity: busy ? 0.5 : pressed ? 0.8 : 1 })}>
              <Text style={{ fontSize: 15, color: c.teal, fontFamily: font(lang, 800) }}>{no}</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={onYes}
              style={({ pressed }) => ({ flex: 1.4, height: 52, borderRadius: 14, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : pressed ? 0.85 : 1 })}>
              <Text style={{ fontSize: 15, color: c.white, fontFamily: font(lang, 800) }}>{yes}</Text></Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
