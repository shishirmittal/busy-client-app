// Camera barcode scanner, shared by Stock, Tagged stock and the Scan tab (Barcode pack).
import React, { useEffect, useRef, useState } from "react";
import { Modal, Pressable, Text, Vibration, View } from "react-native";
import { IconX } from "./icons";
import { allowTrip } from "./lock";
import { c, font, type Lang } from "./theme";

const S = {
  en: { camNo: "Camera not allowed. Allow it in the phone's settings for this app.", camOld: "Update the app to scan with the camera", camHint: "Point at the barcode on the tag" },
  hi: { camNo: "कैमरा की अनुमति नहीं। फ़ोन की सेटिंग में इस ऐप के लिए चालू करें।", camOld: "कैमरे से स्कैन के लिए ऐप अपडेट करें", camHint: "टैग के बारकोड पर कैमरा रखें" },
};

// Camera scanner. expo-camera is only in APKs from 0.2.0 on, so it is loaded carefully: older apps say "update the app".
let cam: any = null;
try { cam = require("expo-camera"); } catch { cam = null; }

export function Scanner({ open, lang, onClose, onCode }: { open: boolean; lang: Lang; onClose: () => void; onCode: (code: string) => void }) {
  const s = S[lang];
  const [ok, setOk] = useState<boolean | null>(null);
  const done = useRef(false);
  useEffect(() => {
    if (!open) return; done.current = false; allowTrip(5);
    if (!cam?.Camera?.getCameraPermissionsAsync) { setOk(null); return; }
    void cam.Camera.getCameraPermissionsAsync().then((r: any) => (r.granted ? setOk(true) : cam.Camera.requestCameraPermissionsAsync().then((x: any) => setOk(!!x.granted)))).catch(() => setOk(false));
  }, [open]);
  const View2 = cam?.CameraView;
  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "#000" }}>
        {View2 && ok ? (
          <View2 style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["code128", "code39", "code93", "ean13", "ean8", "upc_a", "qr", "codabar", "itf14"] }}
            onBarcodeScanned={(e: { data: string }) => { if (done.current || !e?.data) return; done.current = true; onCode(String(e.data)); }} />
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
            <Text style={{ color: "#fff", fontSize: 16, textAlign: "center", fontFamily: font(lang, 700) }}>{!View2 ? s.camOld : ok === false ? s.camNo : ""}</Text>
          </View>
        )}
                <View style={{ position: "absolute", left: 0, right: 0, bottom: 40, alignItems: "center", gap: 16 }}>
          <Text style={{ color: "#fff", fontSize: 14, fontFamily: font(lang, 700) }}>{s.camHint}</Text>
          <Pressable accessibilityLabel="Close" onPress={onClose} style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" }}><IconX size={24} /></Pressable>
        </View>
        <View pointerEvents="none" style={{ position: "absolute", top: "35%", left: "12%", right: "12%", height: 140, borderWidth: 2, borderColor: c.orange, borderRadius: 16 }} />
      </View>
    </Modal>
  );
}

// A camera window that sits inside a page and reads ONE tag, slowly on purpose:
// the tag must be inside the window and give the same number three times running before it counts.
// `on` false = nothing is read (the camera picture may stay).
type Hit = { data: string; cornerPoints?: { x: number; y: number }[] };
export function ScanWindow({ on, lang, onCode }: { on: boolean; lang: Lang; onCode: (code: string) => void }) {
  const s = S[lang];
  const [ok, setOk] = useState<boolean | null>(null);
  const size = useRef({ w: 0, h: 0 }); const same = useRef({ code: "", n: 0, at: 0 }); const taken = useRef(false); const ready = useRef(0);
  useEffect(() => {
    allowTrip(5);
    if (!cam?.Camera?.getCameraPermissionsAsync) return;
    void cam.Camera.getCameraPermissionsAsync().then((r: any) => (r.granted ? setOk(true) : cam.Camera.requestCameraPermissionsAsync().then((x: any) => setOk(!!x.granted)))).catch(() => setOk(false));
  }, []);
  // each start waits a moment, so the tag just handled is not read again by accident
  useEffect(() => { if (on) { taken.current = false; same.current = { code: "", n: 0, at: 0 }; ready.current = Date.now() + 700; } }, [on]);
  function inside(e: Hit) {
    const pts = e.cornerPoints ?? []; const { w, h } = size.current;
    if (!pts.length || !w || !h || pts.every((q) => !q.x && !q.y)) return true; // the phone gave no position
    const x = pts.reduce((a, q) => a + q.x, 0) / pts.length; const y = pts.reduce((a, q) => a + q.y, 0) / pts.length;
    return x > 0 && x < w && y > 0 && y < h;
  }
  function hit(e: Hit) {
    const now = Date.now(); const code = String(e?.data ?? "").trim();
    if (!on || taken.current || !code || now < ready.current) return;
    const z = same.current;
    if (code === z.code && now - z.at < 1200) { z.n += inside(e) ? 1 : 0.2; z.at = now; } else same.current = { code, n: inside(e) ? 1 : 0.2, at: now };
    if (same.current.n < 3) return;
    taken.current = true;
    try { Vibration.vibrate(60); } catch { /* no buzz */ }
    onCode(code);
  }
  const View2 = cam?.CameraView;
  if (!View2 || ok === false) return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }}><Text style={{ color: "#fff", fontSize: 14, textAlign: "center", fontFamily: font(lang, 700) }}>{!View2 ? s.camOld : s.camNo}</Text></View>;
  return (
    <View style={{ flex: 1 }} onLayout={(e) => { size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}>
      {ok ? <View2 style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["code128", "code39", "code93", "ean13", "ean8", "upc_a", "codabar", "itf14"] }} onBarcodeScanned={on ? hit : undefined} /> : null}
      <View pointerEvents="none" style={{ position: "absolute", top: "18%", bottom: "18%", left: "7%", right: "7%", borderWidth: 2, borderColor: c.orange, borderRadius: 12 }} />
    </View>
  );
}
