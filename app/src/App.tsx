import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts, Inter_400Regular, Inter_700Bold, Inter_800ExtraBold, Inter_900Black } from "@expo-google-fonts/inter";
import { Mukta_400Regular, Mukta_700Bold } from "@expo-google-fonts/mukta";
import { lastUser, supabase, within, type LastUser } from "./api";
import { c, font, type Lang } from "./theme";
import { DailySignIn } from "./screens/DailySignIn";
import { FirstSignIn } from "./screens/FirstSignIn";
import { SetPin } from "./screens/SetPin";
import { Main } from "./screens/Main";
import { GRACE_MS, endTrip, onTrip } from "./lock";
import * as Updates from "expo-updates";

type Screen = { k: "loading" } | { k: "first" } | { k: "daily"; u: LastUser } | { k: "set"; token: string; name: string; mobile: string } | { k: "home"; u: LastUser };

export default function App() {
  const [fontsOk] = useFonts({ Inter_400Regular, Inter_700Bold, Inter_800ExtraBold, Inter_900Black, Mukta_400Regular, Mukta_700Bold });
  const [lang, setLang] = useState<Lang>("en");
  const [sc, setSc] = useState<Screen>({ k: "loading" });
  const [update, setUpdate] = useState(false);
  const lockOff = useRef(false);
  const signedAt = useRef(0); // never lock again in the first 30 s after a sign-in
  const flip = () => setLang(lang === "en" ? "hi" : "en");

  useEffect(() => {
    // Over-the-air: if a newer version is waiting at start, fetch it and restart once before showing anything.
    (async () => {
      try {
        if (!__DEV__ && Updates.isEnabled) {
          const u = await Promise.race([Updates.checkForUpdateAsync(), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
          if (u && u.isAvailable) {
            const got = await Promise.race([Updates.fetchUpdateAsync().then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 20000))]);
            if (got) { await Updates.reloadAsync(); return; }
          }
        }
      } catch { /* no network: carry on with what's installed */ }
      const u = await within(lastUser.get().catch(() => null), 6000, null);
      setSc(u ? { k: "daily", u } : { k: "first" });
    })();
  }, []);

  // While the app is open: look for a new version every 10 minutes and when it comes back to the screen.
  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return;
    let lastCheck = Date.now();
    const look = async () => {
      if (update) return;
      try { const u = await Updates.checkForUpdateAsync(); if (u.isAvailable) { await Updates.fetchUpdateAsync(); setUpdate(true); } } catch { /* try later */ }
    };
    const t = setInterval(() => void look(), 10 * 60000);
    const sub = AppState.addEventListener("change", (s) => { if (s === "active" && Date.now() - lastCheck > 60000) { lastCheck = Date.now(); void look(); } });
    return () => { clearInterval(t); sub.remove(); };
  }, [update]);

  // Auto-lock: out of sight for more than 15 s (and not a call / WhatsApp / camera trip the app started) → PIN or fingerprint again.
  const scRef = useRef(sc); scRef.current = sc;
  useEffect(() => {
    let away = 0;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "background") away = Date.now();
      else if (s === "active" && away) {
        const cur = scRef.current; const gone = Date.now() - away; away = 0;
        if (cur.k !== "home" || lockOff.current || Date.now() - signedAt.current < 30000) return;
        if (onTrip()) { endTrip(); return; }
        if (gone > GRACE_MS) setSc({ k: "daily", u: cur.u });
      }
    });
    return () => sub.remove();
  }, []);

  // the shop name and packs last seen, remembered with the person so the next start shows the right buttons at once
  const keptUser = useRef<LastUser | null>(null);
  async function signedIn(u: LastUser) { signedAt.current = Date.now(); setSc({ k: "home", u }); void lastUser.set(u).catch(() => undefined); }
  async function notYou() { await supabase.auth.signOut({ scope: "local" }); await lastUser.clear(); setSc({ k: "first" }); }

  let body: React.ReactNode;
  if (!fontsOk || sc.k === "loading") body = <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color={c.white} /></View>;
  else if (sc.k === "first") body = <FirstSignIn lang={lang} onLang={flip}
      onSetup={(token, name, mobile) => setSc({ k: "set", token, name, mobile })}
      onSignedIn={(mobile, name, role) => void signedIn({ mobile, name, role })} />;
  else if (sc.k === "set") body = <SetPin token={sc.token} name={sc.name} lang={lang} onLang={flip}
      onRestart={() => setSc({ k: "first" })}
      onDone={(role, finger) => void signedIn({ mobile: sc.mobile, name: sc.name, role, finger })} />;
  else if (sc.k === "daily") body = <DailySignIn user={sc.u} lang={lang} onLang={flip} onNotYou={notYou}
      onDone={(role, name) => void signedIn({ ...sc.u, role, name })} />;
  else body = <Main user={sc.u} lang={lang} onLang={flip} onKeep={(x) => { keptUser.current = { ...sc.u, ...(keptUser.current?.mobile === sc.u.mobile ? keptUser.current : {}), ...x }; void lastUser.set(keptUser.current); }}
      onLock={() => setSc({ k: "daily", u: sc.u })} onSignOut={notYou} onLockOff={(off) => { lockOff.current = off; }} />;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.teal }} edges={sc.k === "home" ? ["top"] : ["top", "bottom"]}>
        <StatusBar style="light" />
        {update ? (
          <Pressable onPress={() => void Updates.reloadAsync()} accessibilityRole="button"
            style={{ backgroundColor: c.deepOrange, paddingHorizontal: 16, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Text style={{ flex: 1, color: c.white, fontSize: 13, fontFamily: font(lang, 700) }}>{lang === "hi" ? "नया वर्ज़न तैयार है" : "A new version is ready"}</Text>
            <View style={{ backgroundColor: c.white, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
              <Text style={{ color: c.deepOrange, fontSize: 13, fontFamily: font(lang, 800) }}>{lang === "hi" ? "रीफ़्रेश करें" : "Refresh"}</Text>
            </View>
          </Pressable>
        ) : null}
        {body}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
