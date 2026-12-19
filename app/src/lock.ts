// Auto-lock: the app locks when it has been out of sight for more than 15 seconds.
// Trips the app itself starts (a phone call, WhatsApp, the share sheet, the camera) are let through for 30 minutes.
let tripUntil = 0;
export function allowTrip(minutes = 30) { tripUntil = Date.now() + minutes * 60000; }
export function onTrip() { return Date.now() < tripUntil; }
export function endTrip() { tripUntil = 0; }
export const GRACE_MS = 15000;
