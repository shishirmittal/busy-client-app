// Signed-in part of the app: floating bar + tabs.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { supabase, type LastUser } from "../api";
import { BottomBar, type Tab } from "../nav";
import { t } from "../strings";
import { c, type Lang } from "../theme";
import { ComingSoon, OwnerHome, StaffHome } from "./Homes";
import { MoreMenu, TeamFlow } from "./Team";

export function Main({ user, lang, onLang, onLock, onShop }: { user: LastUser; lang: Lang; onLang: () => void; onLock: () => void; onShop: (s: string) => void }) {
  const s = t(lang);
  const [tab, setTab] = useState<Tab>("home");
  const [team, setTeam] = useState(false);
  const [shop, setShop] = useState(user.shop ?? "");
  useEffect(() => {
    void supabase.from("clients").select("name").limit(2).then(({ data }) => {
      if (data && data.length === 1) { setShop(data[0].name as string); onShop(data[0].name as string); }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const owner = user.role === "owner";
  let body: React.ReactNode;
  if (tab === "home") body = owner ? <OwnerHome shop={shop} name={user.name} lang={lang} onLang={onLang} /> : <StaffHome shop={shop} name={user.name} lang={lang} onLang={onLang} />;
  else if (tab === "more") body = team && owner ? <TeamFlow lang={lang} onBack={() => setTeam(false)} /> : <MoreMenu isOwner={owner} lang={lang} onTeam={() => setTeam(true)} onLock={onLock} />;
  else body = <ComingSoon title={{ customers: s.customers ?? "Customers", followups: "Follow-ups", orders: "Orders" }[tab] as string} lang={lang} />;
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      {body}
      <BottomBar tab={tab} onTab={(k) => { setTab(k); if (k !== "more") setTeam(false); }} lang={lang} />
    </View>
  );
}
