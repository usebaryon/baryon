import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { test } from "node:test";
import { generateRequestDetails, generateVAPIDKeys } from "web-push";

test("a note is encrypted for one device and signed with the desk's key", () => {
  const device = createECDH("prime256v1");
  const p256dh = device.generateKeys().toString("base64url");
  const auth = randomBytes(16);
  const vapid = generateVAPIDKeys();
  const note = JSON.stringify({ title: "Trader traded", body: "Bought $25.00 of SPY", url: "/app", tag: "x" });
  const r = generateRequestDetails({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh, auth: auth.toString("base64url") } }, note, { vapidDetails: { subject: "https://usebaryon.com", publicKey: vapid.publicKey, privateKey: vapid.privateKey }, TTL: 60 });
  assert.match(String(r.headers.Authorization), /^vapid t=/);
  assert.equal(r.headers["Content-Encoding"], "aes128gcm");
  // only the device can open it
  const ece = createRequire(import.meta.url)("http_ece") as { decrypt: (b: Buffer, o: object) => Buffer };
  const open = ece.decrypt(r.body as Buffer, { version: "aes128gcm", privateKey: device, authSecret: auth.toString("base64url") });
  assert.equal(open.toString(), note);
});
