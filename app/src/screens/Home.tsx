// Placeholder home: proves the sign-in key works and the wall shows only this shop.
import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { supabase, type LastUser } from "../api";
import { t } from "../strings";
import { c, font, type Lang } from "../theme";
import { Label } from "../ui";

export function Home(p: { user: LastUser; lang: Lang; onSignOut: () => void; onShop: (shop: string) => void }) {
  const s = t(p.lang);
  const [shop, setShop] = useState<string>(p.user.shop ?? "…");
  useEffect(() => {
    void supabase.from("clients").select("name").limit(5).then(({ data }) => {
      if (data && data.length === 1) { setShop(data[0].name as string); p.onShop(data[0].name as string); }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <View style={{ backgroundColor: c.teal, padding: 20, paddingTop: 28 }}>
        <Label lang={p.lang}>{(p.user.role === "owner" ? s.owner : s.staff).toUpperCase()}</Label>
        <Text style={{ color: c.white, fontSize: 22, marginTop: 6, fontFamily: font(p.lang, 900) }}>{shop}</Text>
        <Text style={{ color: c.tealPale, fontSize: 14, marginTop: 4, fontFamily: font(p.lang) }}>{s.signedInAs} · {p.user.name}</Text>
      </View>
      <View style={{ padding: 16 }}>
        <Pressable accessibilityRole="button" onPress={p.onSignOut} style={{ height: 48, borderRadius: 12, borderWidth: 1, borderColor: c.borderTeal, backgroundColor: c.white, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: c.teal, fontSize: 15, fontFamily: font(p.lang, 800) }}>{s.signOut}</Text>
        </Pressable>
      </View>
    </View>
  );
}
