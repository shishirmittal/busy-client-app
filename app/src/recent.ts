// Items and tagged pieces this person looked up on this phone (newest first), for the staff home.
import * as SecureStore from "expo-secure-store";
export type Recent = { kind: "piece" | "item"; key: string; title: string; sub: string; price: number | null; state?: string; at: number };
let list: Recent[] | null = null;
const KEY = "recent_lookups";
export async function recentList(): Promise<Recent[]> {
  if (list) return list;
  try { list = JSON.parse((await SecureStore.getItemAsync(KEY)) ?? "[]") as Recent[]; } catch { list = []; }
  return list;
}
export async function pushRecent(r: Omit<Recent, "at">) {
  const cur = await recentList();
  list = [{ ...r, at: Date.now() }, ...cur.filter((x) => !(x.kind === r.kind && x.key === r.key))].slice(0, 8);
  try { await SecureStore.setItemAsync(KEY, JSON.stringify(list)); } catch { /* keep in memory */ }
}
export function clearRecent() { list = []; void SecureStore.deleteItemAsync(KEY); }
