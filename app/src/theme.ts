// Colours from the locked design rulebook (17 Dec 2026). Never put white text on `orange`.
export const c = {
  teal: "#0B4A43", tealSoft: "#E7F0ED", tealPale: "#BCD3CE", tealTint: "#9DC0BA",
  orange: "#E0801F", deepOrange: "#B85A0C", orangeOnTeal: "#F5B26B", orangeSoft: "#FBE9D6",
  ink: "#16211F", muted: "#6B7A76", page: "#F6F7F5", border: "#E4E7E3", borderTeal: "#CBD8D4",
  hairline: "#F1F3F0", warn: "#A23A12", warnSoft: "#FBEDE3", good: "#0B6B4F", white: "#FFFFFF",
  onTeal: "rgba(255,255,255,0.14)", onTealBorder: "rgba(255,255,255,0.30)", onTealKey: "rgba(255,255,255,0.08)",
};
export type Lang = "en" | "hi";
export const font = (lang: Lang, weight: 400 | 700 | 800 | 900 = 400) =>
  lang === "hi"
    ? (weight >= 700 ? "Mukta_700Bold" : "Mukta_400Regular")
    : ({ 400: "Inter_400Regular", 700: "Inter_700Bold", 800: "Inter_800ExtraBold", 900: "Inter_900Black" } as const)[weight];
