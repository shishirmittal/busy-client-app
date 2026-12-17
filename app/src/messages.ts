import type { AuthAnswer } from "./api";
import type { S } from "./strings";
export function whyText(a: AuthAnswer, s: S): string | null {
  if (a.ok) return null;
  switch (a.why) {
    case "wrong_pin": return s.wrong(a.tries_left ?? 0);
    case "locked": return s.locked(a.minutes ?? 15);
    case "unknown": return s.unknown;
    case "no_own_pin": return s.noOwnPin;
    case "no_starting_pin": return s.noStarting;
    case "easy_pin": return s.easy;
    case "start_again": return s.startAgain;
    case "shop_paused": return s.paused;
    case "network": return s.network;
    default: return s.network;
  }
}
