// خادم إشعارات لجنة عشيرة القراوعة (Supabase Edge Function)
// يرسل Web Push حقيقياً يصل الجهاز والتطبيق مغلق، عند إيصال جديد أو تحديث التطبيق.
// الأسرار المطلوبة في Supabase: VAPID_PUBLIC_KEY و VAPID_PRIVATE_KEY
// (SUPABASE_URL و SUPABASE_ANON_KEY أو SERVICE_ROLE_KEY يوفرها Supabase تلقائياً عادة)

function getEnv(name) {
  if (typeof Deno !== "undefined" && Deno.env) return Deno.env.get(name) || "";
  if (typeof process !== "undefined" && process.env) return process.env[name] || "";
  return "";
}

const MEMBERS = {
  "تركي صالح الهولا": "turki",
  "راضي عودة حضيري": "radi",
  "عياش الأسمر العياش": "ayash",
};

function b64urlEncode(bytes) {
  let s = "";
  const b = new Uint8Array(bytes);
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function b64urlDecode(str) {
  str = String(str || "").replace(/-/g, "+").replace(/_/g, "/");
  while (str.length % 4) str += "=";
  const bin = atob(str);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function concatBytes(parts) {
  let len = 0;
  parts.forEach((p) => { len += p.length; });
  const out = new Uint8Array(len);
  let off = 0;
  parts.forEach((p) => { out.set(p, off); off += p.length; });
  return out;
}

async function importVapidPrivate() {
  const pub = b64urlDecode(getEnv("VAPID_PUBLIC_KEY"));
  const priv = getEnv("VAPID_PRIVATE_KEY");
  if (pub.length !== 65 || !priv) throw new Error("VAPID keys missing");
  const jwk = {
    kty: "EC", crv: "P-256",
    x: b64urlEncode(pub.slice(1, 33)),
    y: b64urlEncode(pub.slice(33, 65)),
    d: priv,
  };
  return crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}

async function vapidJwt(aud) {
  const header = b64urlEncode(new TextEncoder().encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = b64urlEncode(new TextEncoder().encode(JSON.stringify({
    aud: aud,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: getEnv("PUSH_SUBJECT") || "mailto:a2.ksa2013@gmail.com",
  })));
  const unsigned = header + "." + payload;
  const key = await importVapidPrivate();
  const sig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  return unsigned + "." + b64urlEncode(new Uint8Array(sig));
}

async function hkdf(ikm, salt, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: salt, info: info }, key, length * 8);
  return new Uint8Array(bits);
}

// تشفير حمولة Web Push وفق RFC 8291 (aes128gcm)
async function encryptPayload(subscription, plaintext) {
  const uaPublic = b64urlDecode(subscription.keys.p256dh);
  const authSecret = b64urlDecode(subscription.keys.auth);
  const eph = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", eph.publicKey));
  const uaKey = await crypto.subtle.importKey(
    "raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaKey }, eph.privateKey, 256));
  const keyInfo = concatBytes([
    new TextEncoder().encode("WebPush: info\0"), uaPublic, asPublic]);
  const ikm = await hkdf(shared, authSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(ikm, salt, new TextEncoder().encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(ikm, salt, new TextEncoder().encode("Content-Encoding: nonce\0"), 12);
  const aesKey = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const padded = concatBytes([new TextEncoder().encode(plaintext), new Uint8Array([2])]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, padded));
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096, false);
  return concatBytes([salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher]);
}

async function sendPush(subscription, payloadObj) {
  const endpoint = subscription.endpoint;
  const aud = new URL(endpoint).origin;
  const jwt = await vapidJwt(aud);
  const body = await encryptPayload(subscription, JSON.stringify(payloadObj));
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Authorization": "vapid t=" + jwt + ", k=" + getEnv("VAPID_PUBLIC_KEY"),
      "TTL": "86400",
      "Urgency": "high",
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
    },
    body: body,
  });
  return res.status;
}

function supaHeaders() {
  const key = getEnv("SUPABASE_SERVICE_ROLE_KEY") || getEnv("SUPABASE_ANON_KEY");
  return { "apikey": key, "Authorization": "Bearer " + key, "Content-Type": "application/json" };
}
async function supaSelect(query) {
  const url = getEnv("SUPABASE_URL") + "/rest/v1/campaign_state?" + query;
  const res = await fetch(url, { headers: supaHeaders() });
  if (!res.ok) throw new Error("supabase select " + res.status);
  return res.json();
}
async function supaUpsert(id, data) {
  const url = getEnv("SUPABASE_URL") + "/rest/v1/campaign_state?on_conflict=id";
  const res = await fetch(url, {
    method: "POST",
    headers: Object.assign(supaHeaders(), { "Prefer": "resolution=merge-duplicates" }),
    body: JSON.stringify({ id: id, data: data }),
  });
  return res.ok;
}

const CORS = {
  "Access-Control-Allow-Origin": "https://a2ksa2013-cmyk.github.io",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json" }, CORS),
  });
}

async function handler(req) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method === "GET") return json({ ok: true, service: "qarawa-push" });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let input;
  try { input = await req.json(); } catch (e) { return json({ error: "bad json" }, 400); }

  const type = input.type === "update" ? "update" : "receipt";
  let markerId, payload, excludeMember = "", excludeEndpoint = input.excludeEndpoint || "";

  if (type === "receipt") {
    if (!input.receiptId) return json({ error: "receiptId required" }, 400);
    // تحقق أن الإيصال موجود فعلاً في بيانات الحملة وحديث، فلا تُستخدم الدالة للإزعاج
    const rows = await supaSelect("id=eq.qarawa-app&select=data");
    const state = rows && rows[0] && rows[0].data;
    const receipt = state && (state.receipts || []).filter((r) => r.id === input.receiptId)[0];
    if (!receipt) return json({ error: "receipt not found" }, 404);
    if (Date.now() - (receipt.ts || 0) > 24 * 3600 * 1000) {
      return json({ ok: true, skipped: "old receipt" });
    }
    markerId = "qarawa-push-sent-" + receipt.id;
    // الإشعار لأعضاء اللجنة كلهم عند إضافة إيصال، بمن فيهم الرافع
    excludeMember = "";
    const count = receipt.count || (receipt.names || []).length;
    payload = {
      title: "🧾 إيصال جديد — لجنة عشيرة القراوعة",
      body: "العدد " + count + " والمبلغ " + Number(receipt.amount || count * 800).toLocaleString("en-US") +
        " ريال" + (receipt.by ? "\nأدخله: " + receipt.by : ""),
      tag: "qarawa-receipt-" + receipt.id,
      url: "./index.html",
    };
  } else {
    const version = parseInt(input.version, 10);
    if (!version) return json({ error: "version required" }, 400);
    markerId = "qarawa-push-sent-update-v" + version;
    payload = {
      title: "🔄 تحديث جديد — لجنة عشيرة القراوعة",
      body: "وصل تحديث جديد للتطبيق (v" + version + ")، افتح التطبيق واضغط «تحديث الآن»",
      tag: "qarawa-update-v" + version,
      url: "./index.html",
    };
  }

  // منع تكرار الإشعار نفسه
  const sent = await supaSelect("id=eq." + encodeURIComponent(markerId) + "&select=id");
  if (sent && sent.length) return json({ ok: true, deduped: true });
  await supaUpsert(markerId, { ts: Date.now(), type: type });

  const subRows = await supaSelect("id=like.qarawa-push-sub-*&select=id,data");
  const subs = (subRows || []).filter((row) =>
    row.data && row.data.endpoint && row.data.keys && !row.data.disabled &&
    row.data.member !== excludeMember && row.data.endpoint !== excludeEndpoint);

  let delivered = 0, pruned = 0, failed = 0;
  for (const row of subs) {
    try {
      const status = await sendPush(row.data, payload);
      if (status >= 200 && status < 300) delivered++;
      else if (status === 404 || status === 410) {
        pruned++;
        await supaUpsert(row.id, Object.assign({}, row.data, { disabled: true, disabledAt: Date.now() }));
      } else failed++;
    } catch (e) { failed++; }
  }
  return json({ ok: true, type: type, subscribers: subs.length, delivered: delivered, pruned: pruned, failed: failed });
}

export { handler, encryptPayload, vapidJwt, b64urlDecode, b64urlEncode };

if (typeof Deno !== "undefined" && Deno.serve) {
  Deno.serve(handler);
}
