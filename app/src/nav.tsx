// Floating teal bottom bar (rulebook, option B picked 20 Dec 2026): the selected tab is a solid light tile
// holding its icon AND name, and the tile slides to the tab you tap. The tabs follow the person's packs.
// Also here: the phone's back button (one step back everywhere), the slide-up card above the bar
// (Follow-ups, More), and the pages that slide over each other.
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { Animated, BackHandler, Easing, Keyboard, Pressable, Text, ToastAndroid, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconDoc, IconHome, IconMenu, IconPhone, IconScan, IconBox, IconUser } from "./icons";
import { c, font, type Lang } from "./theme";

export type Tab = "home" | "customers" | "followups" | "orders" | "stock" | "scan" | "more";
const LABELS: Record<Lang, Record<Tab, string>> = {
  en: { home: "Home", customers: "Customers", followups: "Follow-ups", orders: "Quotes", stock: "Stock", scan: "Scan", more: "More" },
  hi: { home: "होम", customers: "ग्राहक", followups: "फॉलो-अप", orders: "कोटेशन", stock: "स्टॉक", scan: "स्कैन", more: "और" },
};
const ICON = { home: IconHome, customers: IconUser, followups: IconPhone, orders: IconDoc, stock: IconBox, scan: IconScan, more: IconMenu };
const BAR_H = 64, GAP = 10, PAD = 4, SIDE = 10;

// Which tabs this person gets: Home and Customers always, then what their packs allow, More last. Five at most.
export function tabsFor(has: (p: string) => boolean): Tab[] {
  const middle: Tab[] = [];
  if (has("collections")) middle.push("followups");
  if (has("sales")) middle.push("orders");
  middle.push("stock");
  if (has("barcode")) middle.push("scan");
  return ["home", "customers", ...middle.slice(0, 2), "more"];
}

// Space a scrolling page must leave at its end so nothing hides behind the bar.
export function useBarSpace() {
  const { bottom } = useSafeAreaInsets();
  return BAR_H + GAP + bottom + 36;
}
export function useBarTop() {
  const { bottom } = useSafeAreaInsets();
  return BAR_H + GAP + bottom;
}

// What lies behind the bar: the page colour, solid from the bar down and one smooth fade above it. It is part of the page,
// so a slide-up card dims it together with everything else (it used to be two flat strips drawn over the dimmed page).
const FADE = 22;
export function BarFloor() {
  const { bottom } = useSafeAreaInsets(); const { width } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: BAR_H + GAP + bottom + FADE }}>
      <Svg width={width} height={FADE}>
        <Defs><LinearGradient id="barfade" x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={c.page} stopOpacity={0} /><Stop offset="1" stopColor={c.page} stopOpacity={1} /></LinearGradient></Defs>
        <Rect x={0} y={0} width={width} height={FADE} fill="url(#barfade)" />
      </Svg>
      <View style={{ flex: 1, backgroundColor: c.page }} />
    </View>
  );
}

export function BottomBar({ tabs, tab, onTab, lang }: { tabs: Tab[]; tab: Tab; onTab: (t: Tab) => void; lang: Lang }) {
  const { bottom } = useSafeAreaInsets();
  const [w, setW] = useState(0);
  const i = Math.max(0, tabs.indexOf(tab));
  const x = useRef(new Animated.Value(i)).current;
  useEffect(() => {
    Animated.spring(x, { toValue: i, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
  }, [i, x]);
  const cell = w > 0 ? (w - PAD * 2) / tabs.length : 0;
  return (
      <View pointerEvents="box-none" style={{ position: "absolute", left: SIDE, right: SIDE, bottom: GAP + bottom }}>
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)}
          style={{ height: BAR_H, borderRadius: 22, backgroundColor: c.teal, flexDirection: "row", alignItems: "stretch", paddingHorizontal: PAD, elevation: 10, shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }}>
          {cell > 0 ? (
            <Animated.View pointerEvents="none" style={{ position: "absolute", top: 5, bottom: 5, left: PAD + 2, width: cell - 4, borderRadius: 16, backgroundColor: c.page,
              transform: [{ translateX: Animated.multiply(x, cell) }] }} />
          ) : null}
          {tabs.map((k) => {
            const on = k === tab; const Ic = ICON[k];
            return (
              <Pressable key={k} accessibilityRole="tab" accessibilityLabel={LABELS[lang][k]} accessibilityState={{ selected: on }} onPress={() => onTab(k)}
                android_ripple={{ color: "rgba(255,255,255,0.10)", borderless: true, radius: 34 }}
                style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 3 }}>
                <Ic color={on ? c.teal : c.tealTint} size={20} />
                {/* The name keeps clear of the tile's edges: fixed size (not the phone's large-text setting), shrinks only if it must. */}
                <View style={{ width: Math.max(0, cell - 12), alignItems: "center" }}>
                  <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} allowFontScaling={false}
                    style={{ fontSize: lang === "hi" ? 10.5 : 10, lineHeight: 13, letterSpacing: -0.1, color: on ? c.teal : c.tealTint, fontFamily: font(lang, on ? 800 : 700), textAlign: "center" }}>{LABELS[lang][k]}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
  );
}

// ---------- phone back button ----------
// Each open layer (a sheet, a detail screen, a sub-page) registers a handler; the newest one runs first.
// It returns true when it handled the press. Main registers the last one: tab → Home → "press again to exit".
type H = { fn: () => boolean };
const stack: H[] = [];
let wired = false;
function wire() {
  if (wired) return; wired = true;
  BackHandler.addEventListener("hardwareBackPress", () => {
    for (let k = stack.length - 1; k >= 0; k--) if (stack[k].fn()) return true;
    return false;
  });
}
export function useBack(active: boolean, fn: () => void) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    if (!active) return;
    wire();
    const h: H = { fn: () => { ref.current(); return true; } };
    stack.push(h);
    return () => { const k = stack.indexOf(h); if (k >= 0) stack.splice(k, 1); };
  }, [active]);
}
// The last step: on Home, the first back press shows a hint, the second within 2 s leaves the app.
export function useExitBack(onHome: boolean, goHome: () => void, lang: Lang) {
  const last = useRef(0);
  useEffect(() => {
    wire();
    const h: H = { fn: () => {
      if (!onHome) { goHome(); return true; }
      const now = Date.now();
      if (now - last.current < 2000) return false;
      last.current = now;
      ToastAndroid.show(lang === "hi" ? "बाहर जाने के लिए फिर से दबाएँ" : "Press back again to exit", ToastAndroid.SHORT);
      return true;
    } };
    stack.unshift(h);
    return () => { const k = stack.indexOf(h); if (k >= 0) stack.splice(k, 1); };
  }, [onHome, goHome, lang]);
}

// ---------- slide-up card that grows out of the bottom bar ----------
export function BarSheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: React.ReactNode }) {
  const { bottom, top } = useSafeAreaInsets();
  const a = useRef(new Animated.Value(0)).current;
  const [shown, setShown] = useState(open);
  useEffect(() => {
    if (open) setShown(true);
    Animated.timing(a, { toValue: open ? 1 : 0, duration: open ? 240 : 180, easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic), useNativeDriver: true })
      .start(({ finished }) => { if (finished && !open) setShown(false); });
  }, [open, a]);
  useBack(open, onClose);
  if (!shown) return null;
  return (
    <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }} pointerEvents={open ? "auto" : "none"}>
      <Animated.View style={{ position: "absolute", left: 0, right: 0, top: -top, bottom: 0, backgroundColor: "rgba(10,20,18,0.45)", opacity: a }}>
        <Pressable accessibilityLabel="Close" style={{ flex: 1 }} onPress={onClose} />
      </Animated.View>
      <Animated.View
        style={{ position: "absolute", left: SIDE, right: SIDE, bottom: BAR_H + GAP + bottom + 10, borderRadius: 24, backgroundColor: c.white, paddingTop: 8, paddingBottom: 8, elevation: 14,
          shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 18, shadowOffset: { width: 0, height: 8 },
          opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }, { scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }}>
        <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.border, alignSelf: "center", marginBottom: 6 }} />
        {children}
      </Animated.View>
    </View>
  );
}
// One line in a slide-up card.
export function SheetItem({ icon, title, sub, count, right, onPress, lang, tone, bare }: { icon: React.ReactNode; title: string; sub?: string; count?: number | null; right?: React.ReactNode; onPress: () => void; lang: Lang; tone?: "warn"; bare?: boolean }) {
  return (
    <Pressable onPress={onPress} android_ripple={{ color: c.hairline }} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 18, paddingVertical: 11, backgroundColor: pressed ? c.page : "transparent" })}>
      <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: bare ? "transparent" : tone === "warn" ? c.warnSoft : c.tealSoft, alignItems: "center", justifyContent: "center" }}>{icon}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 15, color: tone === "warn" ? c.warn : c.ink, fontFamily: font(lang, 700) }}>{title}</Text>
        {sub ? <Text numberOfLines={1} style={{ fontSize: 12, color: c.muted, marginTop: 1, fontFamily: font(lang) }}>{sub}</Text> : null}
      </View>
      {count ? <View style={{ backgroundColor: c.orangeSoft, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 999 }}><Text style={{ fontSize: 12, color: c.deepOrange, fontFamily: font("en", 800) }}>{count}</Text></View> : null}
      {right}
    </Pressable>
  );
}
export function SheetLine() { return <View style={{ height: 1, backgroundColor: c.hairline, marginHorizontal: 18, marginVertical: 4 }} />; }

// ---------- pages on top of each other ----------
// The first page is the list; an opened page slides in over it, full width and solid, and slides away on back.
// The list stays where it was underneath: no blank moment, no reload, same scroll position.
const OnTop = createContext(true);
// Runs fn when this page comes back on top after another page was opened over it (quiet refresh of a list).
export function useReturn(fn: () => void) {
  const top = useContext(OnTop); const was = useRef(top); const ref = useRef(fn); ref.current = fn;
  useEffect(() => { if (top && !was.current) ref.current(); was.current = top; }, [top]);
}
export type PageOf = { key: string; el: React.ReactNode };
export function PageStack({ pages }: { pages: PageOf[] }) {
  const [prev, setPrev] = useState(pages); const [leaving, setLeaving] = useState<PageOf | null>(null);
  const [first] = useState(() => new Set(pages.map((p) => p.key)));
  if (prev !== pages) {
    const top = prev[prev.length - 1], now = pages[pages.length - 1];
    if (top.key !== now.key) {
      first.delete(top.key);
      // going back = the page that was on top is gone and the new top was already there
      setLeaving(!pages.some((p) => p.key === top.key) && prev.some((p) => p.key === now.key) ? top : null);
    }
    setPrev(pages);
  }
  const topKey = pages[pages.length - 1].key, was = useRef(topKey);
  useEffect(() => { if (was.current !== topKey) { was.current = topKey; Keyboard.dismiss(); } }, [topKey]);
  const all = leaving && !pages.some((p) => p.key === leaving.key) ? [...pages, leaving] : pages;
  return (
    <View style={{ flex: 1, overflow: "hidden" }}>
      {all.map((p) => <Layer key={p.key} still={first.has(p.key)} top={p.key === topKey} out={p === leaving} onGone={() => setLeaving((l) => (l?.key === p.key ? null : l))}>{p.el}</Layer>)}
    </View>
  );
}
function Layer({ children, still, top, out, onGone }: { children: React.ReactNode; still: boolean; top: boolean; out: boolean; onGone: () => void }) {
  const { width } = useWindowDimensions();
  const a = useRef(new Animated.Value(still ? 0 : 1)).current; const gone = useRef(onGone); gone.current = onGone;
  useEffect(() => {
    if (still && !out) return;
    Animated.timing(a, { toValue: out ? 1 : 0, duration: out ? 200 : 260, easing: out ? Easing.in(Easing.quad) : Easing.out(Easing.cubic), useNativeDriver: true })
      .start(({ finished }) => { if (finished && out) gone.current(); });
  }, [out]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Animated.View pointerEvents={top ? "auto" : "none"} importantForAccessibility={top ? "auto" : "no-hide-descendants"} style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: c.page, transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }] }}><OnTop.Provider value={top}>{children}</OnTop.Provider></Animated.View>;
}
