import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts, Inter_400Regular, Inter_700Bold, Inter_800ExtraBold, Inter_900Black } from "@expo-google-fonts/inter";
import { Mukta_400Regular, Mukta_700Bold } from "@expo-google-fonts/mukta";
import { lastUser, supabase, type LastUser } from "./api";
import { c, type Lang } from "./theme";
import { DailySignIn } from "./screens/DailySignIn";
import { FirstSignIn } from "./screens/FirstSignIn";
import { SetPin } from "./screens/SetPin";
import { Main } from "./screens/Main";
import * as Updates from "expo-updates";

type Screen = { k: "loading" } | { k: "first" } | { k: "daily"; u: LastUser } | { k: "set"; token: string; name: string; mobile: string } | { k: "home"; u: LastUser };

export default function App() {
  const [fontsOk] = useFonts({ Inter_400Regular, Inter_700Bold, Inter_800ExtraBold, Inter_900Black, Mukta_400Regular, Mukta_700Bold });
  const [lang, setLang] = useState<Lang>("en");
  const [sc, setSc] = useState<Screen>({ k: "loading" });
  const flip = () => setLang(lang === "en" ? "hi" : "en");

  useEffect(() => {
    // Over-the-air: if a newer version is waiting, fetch it and restart once before showing anything.
    (async () => {
      try {
        if (!__DEV__ && Updates.isEnabled) {
          const u = await Promise.race([Updates.checkForUpdateAsync(), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
          if (u && u.isAvailable) { await Updates.fetchUpdateAsync(); await Updates.reloadAsync(); return; }
        }
      } catch { /* no network: carry on with what's installed */ }
      const u = await lastUser.get();
      setSc(u ? { k: "daily", u } : { k: "first" });
    })();
  }, []);

  async function signedIn(u: LastUser) { await lastUser.set(u); setSc({ k: "home", u }); }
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
  else body = <Main user={sc.u} lang={lang} onLang={flip} onShop={(shop) => void lastUser.set({ ...sc.u, shop })}
      onLock={() => setSc({ k: "daily", u: sc.u })} />;

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.teal }} edges={sc.k === "home" ? ["top"] : ["top", "bottom"]}>
        <StatusBar style="light" />
        {body}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
