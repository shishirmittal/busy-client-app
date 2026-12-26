// Signed-in part of the app: floating bar (tabs follow the person's packs), slide-up cards for Follow-ups and More,
// the phone's back button (one step back; on Home press twice to leave), and the screens behind each tab.
import React, { useCallback, useEffect, useState } from "react";
import { Alert, Text, View } from "react-native";
import { supabase, type LastUser } from "../api";
import { BarFloor, BarSheet, BottomBar, PageStack, SheetItem, SheetLine, tabsFor, useExitBack, type Tab } from "../nav";
import { forgetCompany, type Party } from "../shop";
import { c, font, type Lang } from "../theme";
import { VERSION } from "../changelog";
import { IconBox, IconChat, IconDoc, IconLock, IconMenu, IconPhone, IconTeam } from "../icons";
import { CustomersFlow } from "./Customers";
import { FollowupsFlow, fuCounts, type FuView } from "./Followups";
import { OwnerHome, StaffHome } from "./Homes";
import { QuotesFlow } from "./Quotes";
import { StockFlow } from "./Stock";
import { GarmentFlow } from "./Garment";
import { TeamFlow } from "./Team";
import { PacksPage, ProfilePage, WhatsNew } from "./Account";

type MorePage = "profile" | "team" | "packs" | "whatsnew" | null;
type HomeSub = "stock" | "garment" | "scan" | "invoice" | "purchase" | null;
const W = {
  en: { today: "Today's follow-ups", todaySub: "Due today · promises due", all: "Payment follow-ups", allSub: "Everyone owing · by account group", rem: "Follow-up remarks", remSub: "Notes your team left to act on",
    assign: "Assign customers", assignSub: "Owner only · groups and customers to staff", profile: "Profile ›", team: "Team", teamSub: "Add staff, give them packs", packs: "Packs and plan", packsSub: "Essentials · Garment · Barcode · Billing",
    news: "What's new", newsSub: (v: string) => `Version ${v}`, lock: "Lock now", signOut: "Sign out", owner: "Owner", staff: "Staff", myRem: "My remarks", myRemSub: "Notes you left and what was done" },
  hi: { today: "आज के फॉलो-अप", todaySub: "आज बाकी · वादे का दिन", all: "पेमेंट फॉलो-अप", allSub: "सभी बाकी वाले · ग्रुप वार", rem: "फॉलो-अप टिप्पणियाँ", remSub: "टीम की टिप्पणियाँ, जिन पर काम करना है",
    assign: "ग्राहक सौंपें", assignSub: "सिर्फ़ मालिक · ग्रुप और ग्राहक स्टाफ़ को", profile: "प्रोफ़ाइल ›", team: "टीम", teamSub: "स्टाफ़ जोड़ें, पैक दें", packs: "पैक और प्लान", packsSub: "Essentials · Garment · Barcode · Billing",
    news: "नया क्या है", newsSub: (v: string) => `वर्ज़न ${v}`, lock: "अभी लॉक करें", signOut: "साइन आउट", owner: "मालिक", staff: "स्टाफ़", myRem: "मेरी टिप्पणियाँ", myRemSub: "आपकी टिप्पणियाँ और उन पर क्या हुआ" },
};

export function Main({ user, lang, onLang, onLock, onKeep, onSignOut, onLockOff }: { user: LastUser; lang: Lang; onLang: () => void; onLock: () => void; onKeep: (x: { shop?: string; packs?: string[] }) => void; onSignOut: () => void; onLockOff: (off: boolean) => void }) {
  const w = W[lang];
  useState(forgetCompany);   // before the first page reads anything: nothing of the last person's shop is shown or kept
  const [tab, setTab] = useState<Tab>("home");
  const [homeSub, setHomeSub] = useState<HomeSub>(null);
  const [more, setMore] = useState<MorePage>(null);
  const [newsFrom, setNewsFrom] = useState<"sheet" | "profile">("sheet");
  const [fuView, setFuView] = useState<FuView>("today");
  const [sheet, setSheet] = useState<"followups" | "more" | null>(null);
  const [counts, setCounts] = useState<{ today: number; remarks: number }>({ today: 0, remarks: 0 });
  const [shop, setShop] = useState(user.shop ?? "");
  const [packs, setPacks] = useState<string[] | null>(user.packs ?? null);
  const [meId, setMeId] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const [openCust, setOpenCust] = useState<{ code: number; n: number } | null>(null);
  const [openFollow, setOpenFollow] = useState<{ party: Party; n: number } | null>(null);
  const [startQuote, setStartQuote] = useState<{ party: Party; n: number } | null>(null);
  useEffect(() => {
    void supabase.from("clients").select("name").limit(2).then(({ data }) => {
      if (data && data.length === 1) { setShop(data[0].name as string); onKeep({ shop: data[0].name as string }); }
    });
    void supabase.rpc("my_packs").then(({ data, error }) => { if (error) return; const p = (data as string[]) ?? []; setPacks(p); onKeep({ packs: p }); });
    void supabase.rpc("my_profile").then(({ data }) => { if (data) { setMeId(data.id as string); onLockOff(!!data.lock_off); } });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const owner = user.role === "owner";
  const has = (p: string) => (packs === null ? p !== "barcode" && p !== "billing" : packs.includes(p));
  const tabs = tabsFor(has);
  const onFull = useCallback((on: boolean) => setFull(on), []);
  const goHome = useCallback(() => { setTab("home"); setHomeSub(null); setMore(null); }, []);
  useExitBack(tab === "home" && !homeSub, goHome, lang);

  function pressTab(k: Tab) {
    if (k === "followups") { setSheet(sheet === "followups" ? null : "followups"); void fuCounts(meId).then(setCounts); return; }
    if (k === "more") { setSheet(sheet === "more" ? null : "more"); return; }
    setSheet(null); setTab(k); setHomeSub(null); setMore(null); setFull(false); setOpenCust(null); setOpenFollow(null); setStartQuote(null);
  }
  const openFu = (v: FuView) => { setSheet(null); setFuView(v); setTab("followups"); setOpenFollow(null); };
  const openMore = (p: MorePage) => { setSheet(null); setMore(p); setTab("more"); };
  const go = (k: "followups" | "orders" | "customers" | "stock" | "garment" | "scan" | "invoice" | "purchase") => {
    if (k === "followups") openFu("today");
    else if (k === "stock" || k === "garment" || k === "scan" || k === "invoice" || k === "purchase") { setTab("home"); setHomeSub(k); }
    else setTab(k);
  };

  // A tab is shown at once, with what it last held. Only a page opened from inside a tab slides in over it.
  const billing = homeSub === "invoice" || homeSub === "purchase";
  let body: React.ReactNode; let sub: React.ReactNode = null; let subKey = ""; let key: string = tab;
  if (tab === "home" && (homeSub === "invoice" || homeSub === "purchase"))
    sub = <QuotesFlow key={homeSub} kind={homeSub} lang={lang} shop={shop} allowed={has(homeSub === "invoice" ? "billing" : "barcode")} onFull={onFull} onBack={() => setHomeSub(null)} />;
  else if (tab === "home" && homeSub === "garment") sub = <GarmentFlow lang={lang} owner={owner} canScan={has("barcode")} onBack={() => setHomeSub(null)} />;
  else if (tab === "home" && homeSub === "scan") sub = has("garment") ? <GarmentFlow lang={lang} owner={owner} canScan startScan onBack={() => setHomeSub(null)} />
    : <StockFlow lang={lang} owner={owner} canScan startScan onBack={() => setHomeSub(null)} />;
  else if (tab === "home" && homeSub === "stock") sub = <StockFlow lang={lang} owner={owner} canScan={has("barcode")} onBack={() => setHomeSub(null)} />;
  if (homeSub) subKey = `home-${homeSub}`;
  if (tab === "home") body = owner
    ? <OwnerHome shop={shop} name={user.name} lang={lang} onLang={onLang} onGo={go} garment={has("garment")} canFollow={has("collections")} canQuote={has("sales")} canBill={has("billing")} canBuy={has("barcode")}
        onCustomer={(code) => { setOpenCust({ code, n: Date.now() }); setTab("customers"); }} />
    : <StaffHome shop={shop} name={user.name} meId={meId} lang={lang} onLang={onLang} onGo={go} garment={has("garment")} canScan={has("barcode")} canFollow={has("collections")} canQuote={has("sales")} canBill={has("billing")} canBuy={has("barcode")}
        onCustomer={(code) => { setOpenCust({ code, n: Date.now() }); setTab("customers"); }} />;
  else if (tab === "scan") body = has("garment") ? <GarmentFlow lang={lang} owner={owner} canScan startScan onBack={goHome} /> : <StockFlow lang={lang} owner={owner} canScan startScan />;
  else if (tab === "stock") body = has("garment") ? <GarmentFlow lang={lang} owner={owner} canScan={has("barcode")} /> : <StockFlow lang={lang} owner={owner} canScan={has("barcode")} />;
  else if (tab === "more") {
    const news = more === "whatsnew", over = news && newsFrom === "profile";
    const newsPage = <WhatsNew lang={lang} onBack={() => (newsFrom === "profile" ? setMore("profile") : goHome())} />;
    key = `more-${over ? "profile" : more}`;
    if (over) { sub = newsPage; subKey = "whatsnew"; }
    body = more === "team" && owner ? <TeamFlow lang={lang} onBack={goHome} />
      : more === "packs" ? <PacksPage lang={lang} onBack={goHome} />
      : news && !over ? newsPage
      : <ProfilePage lang={lang} onBack={goHome} onWhatsNew={() => { setNewsFrom("profile"); setMore("whatsnew"); }} onSignOut={onSignOut} onLockOff={onLockOff} />;
  }
  else if (tab === "customers") body = <CustomersFlow lang={lang} owner={owner} open={openCust} canFollow={has("collections")} canQuote={has("sales")}
    onFollow={(party) => { setOpenFollow({ party, n: Date.now() }); setFuView("today"); setTab("followups"); }}
    onQuote={(party) => { setStartQuote({ party, n: Date.now() }); setTab("orders"); }} />;
  else if (tab === "followups") { key = `fu-${fuView}`; body = <FollowupsFlow lang={lang} view={fuView} userName={user.name} meId={meId} owner={owner} open={openFollow} allowed={has("collections")}
    onOpenCustomer={(code) => { setOpenCust({ code, n: Date.now() }); setTab("customers"); }} />; }
  else body = <QuotesFlow lang={lang} shop={shop} allowed={has("sales")} start={startQuote} onFull={onFull} />;
  const pages = [{ key, el: body }]; if (sub) pages.push({ key: subKey, el: sub });
  const bar = !(full && (tab === "orders" || (tab === "home" && billing)));

  const shownTab: Tab = sheet ?? (tabs.includes(tab) ? tab : "home");
  const signOutAsk = () => Alert.alert(lang === "hi" ? "इस फ़ोन से साइन आउट करें?" : "Sign out of this phone?", lang === "hi" ? "फिर से साइन इन के लिए मोबाइल नंबर और PIN लगेगा।" : "You will need your mobile number and PIN to sign in again.",
    [{ text: lang === "hi" ? "रहने दें" : "Cancel", style: "cancel" }, { text: w.signOut, style: "destructive", onPress: onSignOut }]);
  const initials = user.name.split(" ").filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase();
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <PageStack key={key} pages={pages} />
      {bar ? <BarFloor /> : null}
      <BarSheet open={sheet === "followups"} onClose={() => setSheet(null)}>
        <SheetItem icon={<IconMenu color={c.teal} size={20} />} title={w.today} sub={w.todaySub} count={counts.today} onPress={() => openFu("today")} lang={lang} />
        <SheetItem icon={<IconPhone color={c.teal} size={20} />} title={w.all} sub={w.allSub} onPress={() => openFu("all")} lang={lang} />
        <SheetItem icon={<IconChat color={c.teal} size={20} />} title={owner ? w.rem : w.myRem} sub={owner ? w.remSub : w.myRemSub} count={owner ? counts.remarks : null} onPress={() => openFu("remarks")} lang={lang} />
        {owner ? <><SheetLine /><SheetItem icon={<IconTeam color={c.teal} size={20} />} title={w.assign} sub={w.assignSub} onPress={() => openFu("assign")} lang={lang} /></> : null}
      </BarSheet>
      <BarSheet open={sheet === "more"} onClose={() => setSheet(null)}>
        <SheetItem bare icon={<View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: c.teal, alignItems: "center", justifyContent: "center" }}><Text style={{ color: c.white, fontSize: 14, fontFamily: font("en", 800) }}>{initials}</Text></View>} title={user.name} sub={`${owner ? w.owner : w.staff} · ${user.mobile.replace(/^(\d{5})(\d{5})$/, "$1 $2")}`}
          right={<Text style={{ fontSize: 13, color: c.teal, fontFamily: font(lang, 800) }}>{w.profile}</Text>} onPress={() => openMore("profile")} lang={lang} />
        <SheetLine />
        {owner ? <SheetItem icon={<IconTeam color={c.teal} size={20} />} title={w.team} sub={w.teamSub} onPress={() => openMore("team")} lang={lang} /> : null}
        {owner ? <SheetItem icon={<IconBox color={c.teal} size={20} />} title={w.packs} sub={w.packsSub} onPress={() => openMore("packs")} lang={lang} /> : null}
        <SheetItem icon={<IconDoc color={c.teal} size={20} />} title={w.news} sub={w.newsSub(VERSION)} onPress={() => { setNewsFrom("sheet"); openMore("whatsnew"); }} lang={lang} />
        <SheetLine />
        <SheetItem icon={<IconLock color={c.teal} size={20} />} title={w.lock} onPress={() => { setSheet(null); onLock(); }} lang={lang}
          right={<Text onPress={() => { setSheet(null); signOutAsk(); }} suppressHighlighting style={{ fontSize: 14, color: c.warn, fontFamily: font(lang, 800), paddingVertical: 8, paddingLeft: 12 }}>{w.signOut}</Text>} />
      </BarSheet>
      {bar ? <BottomBar tabs={tabs} tab={shownTab} onTab={pressTab} lang={lang} /> : null}
    </View>
  );
}
