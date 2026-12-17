// J · Owner home and K · Staff home (rulebook). Figures are samples until Busy is linked.
import React from "react";
import { Text, View } from "react-native";
import { Avatar, Card, CardHead, Chip, Header, Row, SectionTitle, Tile, PageScroll } from "../blocks";
import { IconBox, IconCheck, IconDoc, IconPhone, IconSend } from "../icons";
import { t } from "../strings";
import { c, font, type Lang } from "../theme";
import { LangButton } from "../ui";

function SampleBar({ lang }: { lang: Lang }) {
  return <View style={{ marginTop: 12, alignSelf: "flex-start", backgroundColor: "rgba(255,255,255,0.10)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
    <Text style={{ color: c.tealPale, fontSize: 11, fontFamily: font(lang, 700) }}>{t(lang).sample}</Text></View>;
}

export function OwnerHome({ shop, name, lang, onLang }: { shop: string; name: string; lang: Lang; onLang: () => void }) {
  const s = t(lang);
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={s.owner.toUpperCase()} title={shop} lang={lang} right={<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><LangButton lang={lang} onToggle={onLang} /><Avatar name={name} /></View>}>
        <Text style={{ marginTop: 18, fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.tealTint, fontFamily: font(lang, 800) }}>{s.salesToday}</Text>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", marginTop: 4 }}>
          <Text style={{ fontSize: 40, color: c.white, fontFamily: font("en", 900), lineHeight: 44 }}>₹1,84,250</Text>
          <View style={{ borderWidth: 1, borderColor: c.onTealBorder, backgroundColor: c.onTeal, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, marginBottom: 6 }}><Text style={{ fontSize: 12, lineHeight: 16, color: c.white, fontFamily: font("en", 800) }}>▲ 12%</Text></View>
        </View>
        <Text style={{ fontSize: 13, color: c.tealPale, marginTop: 6, fontFamily: font(lang) }}>{s.vsLast}</Text>
        <View style={{ height: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)", marginTop: 14 }}><View style={{ width: "62%", height: 6, borderRadius: 999, backgroundColor: c.orange }} /></View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
          <Text style={{ fontSize: 12, color: c.tealTint, fontFamily: font(lang) }}>{s.monthSoFar}</Text>
          <Text style={{ fontSize: 12, color: c.tealTint, fontFamily: font(lang) }}>{s.target}</Text>
        </View>
        <SampleBar lang={lang} />
      </Header>
      <SectionTitle text={s.shopWork} lang={lang} />
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        <Tile tone="teal" title={s.payCalls} sub={s.payCallsSub} icon={<IconPhone />} lang={lang} />
        <Tile tone="orange" title={s.newQuote} sub={s.newQuoteSub} icon={<IconDoc />} lang={lang} />
      </View>
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        <Tile tone="white" title={s.sendLedger} sub={s.onWa} icon={<IconSend color={c.teal} size={18} />} lang={lang} />
        <Tile tone="white" title={s.ordersN} sub={s.toDispatch} icon={<IconBox color="#B35E0C" size={18} />} lang={lang} />
      </View>
      <SectionTitle text={s.money} lang={lang} />
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        {[["₹22.40 L", s.toCollect, s.over40, c.warn], ["₹96,400", s.collectedToday, s.receipts, c.good]].map(([v, l, x, col]) => (
          <View key={l} style={{ flex: 1, backgroundColor: c.white, borderWidth: 1, borderColor: c.border, borderRadius: 14, padding: 14 }}>
            <Text style={{ fontSize: 22, color: c.teal, fontFamily: font("en", 900) }}>{v}</Text>
            <Text style={{ fontSize: 13, color: c.muted, fontFamily: font(lang) }}>{l}</Text>
            <Text style={{ fontSize: 12, color: col, marginTop: 8, fontFamily: font(lang, 700) }}>{x}</Text>
          </View>
        ))}
      </View>
      <Card>
        <CardHead title={s.needsEye} right={s.seeAll} lang={lang} />
        <Row lang={lang} tag={<Chip text={s.rate0} tone="warn" lang={lang} />} title="INV/2627/4512" sub="Ravi · 4:12 PM" right={<Text style={{ fontFamily: font("en", 800), color: c.ink }}>₹12,400</Text>} />
        <Row lang={lang} tag={<Chip text={s.deleted} tone="warn" lang={lang} />} title="Receipt · Verma Traders" sub="Amit · 2:40 PM" right={<Text style={{ fontFamily: font("en", 800), color: c.ink }}>₹18,000</Text>} />
        <Row lang={lang} tag={<Chip text={s.belowCost} tone="orange" lang={lang} />} title="INV/2627/4498" sub="Ravi · 11:05 AM" right={<Text style={{ fontFamily: font("en", 800), color: c.warn }}>−₹1,860</Text>} />
      </Card>
    </PageScroll>
  );
}

export function StaffHome({ shop, name, lang, onLang }: { shop: string; name: string; lang: Lang; onLang: () => void }) {
  const s = t(lang);
  const call = (n: string, g: string, a: string, d: string) => (
    <Row key={n} lang={lang} title={n} sub={g} right={<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View style={{ alignItems: "flex-end" }}><Text style={{ fontFamily: font("en", 800), color: c.ink }}>{a}</Text><Text style={{ fontSize: 11, color: c.warn, fontFamily: font(lang, 700) }}>{d}</Text></View>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: c.deepOrange, alignItems: "center", justifyContent: "center" }}><IconPhone size={18} /></View></View>} />
  );
  return (
    <PageScroll style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={`${s.staff.toUpperCase()} · ${shop.toUpperCase()}`} title={name} lang={lang} right={<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><LangButton lang={lang} onToggle={onLang} /><Avatar name={name} /></View>}>
        <Text style={{ marginTop: 18, fontSize: 10, letterSpacing: lang === "hi" ? 0 : 1.2, color: c.tealTint, fontFamily: font(lang, 800) }}>{s.yourCalls}</Text>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 4 }}>
          <Text style={{ fontSize: 40, color: c.white, fontFamily: font("en", 900), lineHeight: 44 }}>7</Text>
          <Text style={{ fontSize: 16, color: c.tealPale, fontFamily: font(lang, 700) }}>{s.ofDone}</Text>
        </View>
        <View style={{ height: 6, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)", marginTop: 14 }}><View style={{ width: "28%", height: 6, borderRadius: 999, backgroundColor: c.orange }} /></View>
        <Text style={{ fontSize: 12, color: c.tealTint, marginTop: 6, fontFamily: font(lang) }}>{s.callsLeft}</Text>
        <SampleBar lang={lang} />
      </Header>
      <SectionTitle text={s.myWork} lang={lang} />
      <View style={{ flexDirection: "row", gap: 10, marginHorizontal: 16, marginTop: 10 }}>
        <Tile tone="teal" title={s.myTasks} sub={s.myTasksSub} icon={<IconCheck />} lang={lang} />
        <Tile tone="orange" title={s.toPick} sub={s.toPickSub} icon={<IconBox />} lang={lang} />
      </View>
      <Card>
        <CardHead title={s.callNext} right={s.all18} lang={lang} />
        {call("Verma Traders", "Jaora route · last call 9 Dec", "₹84,200", "52 days")}
        {call("Gupta Electricals", "Retail · promised today", "₹46,750", "44 days")}
        {call("Shree Ram Hardware", "Neemuch route", "₹31,900", "41 days")}
      </Card>
    </PageScroll>
  );
}

export function ComingSoon({ title, lang }: { title: string; lang: Lang }) {
  const s = t(lang);
  return (
    <View style={{ flex: 1, backgroundColor: c.page }}>
      <Header label={title.toUpperCase()} title={title} lang={lang} />
      <Text style={{ margin: 16, color: c.muted, fontSize: 14, fontFamily: font(lang) }}>{s.comingSoon}</Text>
    </View>
  );
}
