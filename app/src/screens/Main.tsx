// Signed-in part of the app: floating bar + tabs.
import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { supabase, type LastUser } from "../api";
import { BottomBar, type Tab } from "../nav";
import { forgetCompany, type Party } from "../shop";
import { c, type Lang } from "../theme";
import { CustomersFlow } from "./Customers";
import { FollowupsFlow } from "./Followups";
import { OwnerHome, StaffHome } from "./Homes";
import { QuotesFlow } from "./Quotes";
import { StockFlow } from "./Stock";
import { GarmentFlow } from "./Garment";
import { MoreMenu, TeamFlow } from "./Team";

export function Main({ user, lang, onLang, onLock, onShop }: { user: LastUser; lang: Lang; onLang: () => void; onLock: () => void; onShop: (s: string) => void }) {
  const [tab, setTab] = useState<Tab>("home");
  const [team, setTeam] = useState(false);
  const [stock, setStock] = useState(false);
  const [garment, setGarment] = useState(false);
  const [shop, setShop] = useState(user.shop ?? "");
  const [packs, setPacks] = useState<string[] | null>(null);
  const [full, setFull] = useState(false);
  // jumps between tabs: open a customer, start a follow-up or a quotation for one
  const [openCust, setOpenCust] = useState<{ code: number; n: number } | null>(null);
  const [openFollow, setOpenFollow] = useState<{ party: Party; n: number } | null>(null);
  const [startQuote, setStartQuote] = useState<{ party: Party; n: number } | null>(null);
  useEffect(() => {
    forgetCompany();
    void supabase.from("clients").select("name").limit(2).then(({ data }) => {
      if (data && data.length === 1) { setShop(data[0].name as string); onShop(data[0].name as string); }
    });
    // packs this person may use; if the server can't say (older database), let the screens decide
    void supabase.rpc("my_packs").then(({ data, error }) => setPacks(error ? null : ((data as string[]) ?? [])));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const owner = user.role === "owner";
  const has = (p: string) => packs === null || packs.includes(p);
  const onFull = useCallback((on: boolean) => setFull(on), []);
  let body: React.ReactNode;
  if (tab === "home" && garment) body = <GarmentFlow lang={lang} onBack={() => setGarment(false)} />;
  else if (tab === "home" && stock) body = <StockFlow lang={lang} owner={owner} onBack={() => setStock(false)} />;
  else if (tab === "home") body = owner ? <OwnerHome shop={shop} name={user.name} lang={lang} onLang={onLang}
    onGo={(k) => { if (k === "stock") setStock(true); else if (k === "garment") setGarment(true); else setTab(k); }} garment={!!packs?.includes("garment")}
    onCustomer={(code) => { setOpenCust({ code, n: Date.now() }); setTab("customers"); }} /> : <StaffHome shop={shop} name={user.name} lang={lang} onLang={onLang} onGo={(k) => { if (k === "stock") setStock(true); else if (k === "garment") setGarment(true); else setTab(k); }} garment={!!packs?.includes("garment")} />;
  else if (tab === "more") body = team && owner ? <TeamFlow lang={lang} onBack={() => setTeam(false)} /> : <MoreMenu isOwner={owner} lang={lang} onTeam={() => setTeam(true)} onLock={onLock} />;
  else if (tab === "customers") body = <CustomersFlow lang={lang} open={openCust} canFollow={has("collections")} canQuote={has("sales")}
    onFollow={(party) => { setOpenFollow({ party, n: Date.now() }); setTab("followups"); }}
    onQuote={(party) => { setStartQuote({ party, n: Date.now() }); setTab("orders"); }} />;
  else if (tab === "followups") body = <FollowupsFlow lang={lang} userName={user.name} open={openFollow} allowed={has("collections")}
    onOpenCustomer={(code) => { setOpenCust({ code, n: Date.now() }); setTab("customers"); }} />;
  else body = <QuotesFlow lang={lang} shop={shop} allowed={has("sales")} start={startQuote} onFull={onFull} />;
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      {body}
      {full && tab === "orders" ? null : <BottomBar tab={tab} onTab={(k) => { setTab(k); setStock(false); setGarment(false); if (k !== "more") setTeam(false); setFull(false); setOpenCust(null); setOpenFollow(null); setStartQuote(null); }} lang={lang} />}
    </View>
  );
}
