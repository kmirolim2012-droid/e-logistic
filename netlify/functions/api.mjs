// E-Logistic server: Netlify Functions + Netlify Blobs (umumiy baza)
import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

export const config = { path: "/api" };

const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store" } });
const E = (m) => J({ err: m });
const uid = () => crypto.randomBytes(6).toString("hex");
const txt = (v, n) => String(v ?? "").trim().slice(0, n);
const hash = (p, s = crypto.randomBytes(16).toString("hex")) => s + ":" + crypto.scryptSync(p, s, 32).toString("hex");
const same = (a, b) => { a = Buffer.from(a); b = Buffer.from(b); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const chk = (p, h) => { const [s, x] = String(h).split(":"); if (!s || !x) return false; return same(x, crypto.scryptSync(p, s, 32).toString("hex")); };
const FMT = { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" };
const canTake = (o, u) => {
  if (o.tur && o.tur !== "Umumiy" && u.fura && u.fura !== "Umumiy" && u.fura !== o.tur) return "Bu zakas «" + o.tur + "» talab qiladi";
  if (u.sig && o.kg > u.sig * 1000) return "Fura sig‘imi yetmaydi (" + u.sig + " t)";
  return "";
};

export default async (req) => {
  if (req.method !== "POST") return E("POST kerak");
  let b; try { b = await req.json(); } catch { return E("Noto‘g‘ri so‘rov"); }
  // Eski (keshlangan) sayt versiyasi bilan moslik: u amal nomi o‘rniga koordinata yuborgan
  if (Array.isArray(b.a) && b.yuk) { b.pa = b.a; b.pb = b.b; b.a = "newOrder"; }
  const S = getStore({ name: "elogistic", consistency: "strong" });
  const get = async (k, d) => (await S.get(k, { type: "json" })) ?? d;

  let sec = await S.get("secret");
  if (!sec) { sec = crypto.randomBytes(32).toString("hex"); await S.set("secret", sec); }
  let users = await get("users", null);
  if (!users) {
    users = [{ id: "u0", ism: "Admin", fam: "", tel: "", yosh: 0, rol: "admin", login: "admin", parol: hash("admin123"), t: Date.now() }];
    await S.setJSON("users", users);
  }
  const orders = await get("orders", []), msgs = await get("msgs", []), loc = await get("loc", {});
  const dirty = new Set();
  const sign = (id) => { const p = Buffer.from(JSON.stringify({ u: id, e: Date.now() + 30 * 864e5 })).toString("base64url"); return p + "." + crypto.createHmac("sha256", sec).update(p).digest("base64url"); };
  const verify = (t) => { try { const [p, s] = String(t).split("."); if (!p || !same(s || "", crypto.createHmac("sha256", sec).update(p).digest("base64url"))) return null; const d = JSON.parse(Buffer.from(p, "base64url")); return d.e > Date.now() ? d.u : null; } catch { return null; } };

  const a = b.a;
  if (a === "stats") {
    return J({ pub: { u: users.filter((x) => x.rol !== "admin").length, o: orders.length, d: orders.filter((o) => o.st === "done").length } });
  }
  let me = null, issue = false;
  if (a === "register") {
    const l = txt(b.login, 30), p = String(b.parol || ""), rol = b.rol === "driver" ? "driver" : "cust";
    const ism = txt(b.ism, 40), fam = txt(b.fam, 40), tel = txt(b.tel, 20), yosh = +b.yosh;
    if (!ism || !fam || tel.replace(/\D/g, "").length < 9 || !(yosh >= 16 && yosh <= 80)) return E("Ma’lumotlar noto‘g‘ri to‘ldirilgan");
    if (l.length < 3) return E("Login kamida 3 belgi");
    if (p.length < 4) return E("Parol kamida 4 belgi");
    if (users.some((x) => x.login.toLowerCase() === l.toLowerCase())) return E("Bu login band, boshqasini tanlang");
    const u = { id: uid(), ism, fam, tel, yosh, rol, login: l, parol: hash(p), t: Date.now() };
    if (rol === "driver") {
      u.fura = txt(b.fura, 30) || "Umumiy"; u.raq = txt(b.raq, 20); u.sig = +b.sig || 0;
      if (!u.raq || !(u.sig > 0)) return E("Fura raqami va sig‘imini kiriting");
    }
    users.push(u); dirty.add("users"); me = u; issue = true;
  } else if (a === "login") {
    const u = users.find((x) => x.login.toLowerCase() === txt(b.login, 30).toLowerCase());
    if (!u || !chk(String(b.parol || ""), u.parol)) return E("Login yoki parol noto‘g‘ri");
    if (u.blk) return E("Akkaunt bloklangan. Admin bilan bog‘laning");
    me = u; issue = true;
  } else {
    const id = verify(b.tok); me = users.find((x) => x.id === id);
    if (!me || me.blk) return J({ err: "auth" }, 401);
  }

  const ADM = me.rol === "admin", ord = () => orders.find((o) => o.id === b.id);
  const tl = (o, s) => (o.tl = o.tl || []).push({ s, t: Date.now() });
  const give = (o, did, narx) => { o.st = "taken"; o.did = did; if (narx) o.narx = narx; o.pin = String(1000 + crypto.randomInt(9000)); tl(o, "taken"); dirty.add("orders"); };

  switch (a) {
    case "register": case "login": case "sync": break;
    case "newOrder": {
      if (me.rol !== "cust") return E("Faqat zakas beruvchi zakas bera oladi");
      const o = { id: uid(), cid: me.id, yuk: txt(b.yuk, 80), from: txt(b.from, 60), to: txt(b.to, 60), kg: +b.kg, narx: +b.narx, izoh: txt(b.izoh, 300), tur: txt(b.tur, 30) || "Umumiy", yd: txt(b.yd, 12), st: "new", did: null, ts: Date.now(), offers: [], date: new Date().toLocaleString("ru-RU", FMT) };
      if (!o.yuk || !o.from || !o.to || !(o.kg > 0) || !(o.narx > 0)) return E("Barcha majburiy maydonlarni to‘ldiring");
      const pt = (p) => Array.isArray(p) && p.length === 2 && p.every((x) => isFinite(+x)) ? p.map(Number) : null;
      if (pt(b.pa) && pt(b.pb)) { o.a = pt(b.pa); o.b = pt(b.pb); if (+b.km > 0) o.km = Math.round(+b.km); }
      orders.push(o); dirty.add("orders"); break;
    }
    case "take": {
      const o = ord();
      if (me.rol !== "driver") return E("Faqat haydovchi zakas oladi");
      if (!o || o.st !== "new") return E("Zakas allaqachon olingan");
      const e = canTake(o, me); if (e) return E(e);
      give(o, me.id); break;
    }
    case "offer": {
      const o = ord(), n = +b.narx;
      if (me.rol !== "driver" || !o || o.st !== "new") return E("Zakas topilmadi");
      const e = canTake(o, me); if (e) return E(e);
      if (!(n >= 1000)) return E("Narx noto‘g‘ri");
      o.offers = (o.offers || []).filter((x) => x.did !== me.id); o.offers.push({ did: me.id, narx: n, t: Date.now() }); dirty.add("orders"); break;
    }
    case "accept": {
      const o = ord(), f = o && (o.offers || []).find((x) => x.did === b.did);
      if (!o || o.cid !== me.id || o.st !== "new" || !f) return E("Taklif topilmadi");
      give(o, f.did, f.narx); break;
    }
    case "setSt": {
      const o = ord(), s = b.s;
      if (!o || !["new", "taken", "done", "cancel"].includes(s)) return E("Noto‘g‘ri so‘rov");
      if (ADM) { /* admin hammasini qila oladi */ }
      else if (o.cid === me.id && o.st === "new" && s === "cancel") { }
      else if (me.rol === "driver" && o.did === me.id && o.st === "taken" && s === "done") { if (String(b.pin || "") !== o.pin) return E("PIN noto‘g‘ri"); }
      else return E("Ruxsat yo‘q");
      o.st = s; if (s === "new") { o.did = null; o.pin = null; } tl(o, s); dirty.add("orders"); break;
    }
    case "rate": {
      const o = ord(), n = +b.n;
      if (!o || o.cid !== me.id || o.st !== "done" || o.rate || !(n >= 1 && n <= 5)) return E("Baholab bo‘lmaydi");
      o.rate = Math.round(n); dirty.add("orders"); break;
    }
    case "msg": {
      const o = orders.find((x) => x.id === b.oid), t = txt(b.text, 500);
      if (!o || !t || !o.did || (o.cid !== me.id && o.did !== me.id)) return E("Chat mavjud emas");
      msgs.push({ id: uid(), oid: o.id, uid: me.id, text: t, t: Date.now() }); dirty.add("msgs"); break;
    }
    case "setLoc": {
      const p = Array.isArray(b.p) ? b.p.map(Number) : [];
      if (me.rol !== "driver" || p.length !== 2 || p.some((x) => !isFinite(x))) return E("Noto‘g‘ri joylashuv");
      loc[me.id] = { p, t: Date.now() }; dirty.add("loc"); break;
    }
    case "clearLoc": if (loc[me.id]) { delete loc[me.id]; dirty.add("loc"); } break;
    case "profile": {
      const pw = String(b.parol || "");
      if (pw && pw.length < 4) return E("Parol kamida 4 belgi");
      if (!ADM) {
        const ism = txt(b.ism, 40), tel = txt(b.tel, 20);
        if (!ism || tel.replace(/\D/g, "").length < 9) return E("Ism va telefonni to‘g‘ri kiriting");
        me.ism = ism; me.fam = txt(b.fam, 40); me.tel = tel;
        if (me.rol === "driver") { me.fura = txt(b.fura, 30) || me.fura; me.raq = txt(b.raq, 20) || me.raq; me.sig = +b.sig || me.sig; }
      }
      if (pw) me.parol = hash(pw);
      dirty.add("users"); break;
    }
    case "assign": {
      if (!ADM) return E("Ruxsat yo‘q");
      const o = ord(); if (!o) return E("Topilmadi");
      const d = b.did ? users.find((x) => x.id === b.did && x.rol === "driver") : null;
      if (b.did && !d) return E("Haydovchi topilmadi");
      if (d) { if (o.st === "new") give(o, d.id); else o.did = d.id; }
      else { o.did = null; if (o.st === "taken") { o.st = "new"; o.pin = null; } }
      dirty.add("orders"); break;
    }
    case "delOrder": {
      if (!ADM) return E("Ruxsat yo‘q");
      const i = orders.findIndex((o) => o.id === b.id); if (i < 0) return E("Topilmadi");
      orders.splice(i, 1); for (let k = msgs.length - 1; k >= 0; k--) if (msgs[k].oid === b.id) msgs.splice(k, 1);
      dirty.add("orders"); dirty.add("msgs"); break;
    }
    case "delUser": {
      const u = users.find((x) => x.id === b.id);
      if (!ADM || !u || u.rol === "admin") return E("Ruxsat yo‘q");
      users.splice(users.indexOf(u), 1);
      for (let k = orders.length - 1; k >= 0; k--) {
        const o = orders[k];
        if (o.cid === u.id) { orders.splice(k, 1); for (let m = msgs.length - 1; m >= 0; m--) if (msgs[m].oid === o.id) msgs.splice(m, 1); }
        else if (o.did === u.id) { o.did = null; if (o.st === "taken") { o.st = "new"; o.pin = null; } }
      }
      delete loc[u.id]; ["users", "orders", "msgs", "loc"].forEach((k) => dirty.add(k)); break;
    }
    case "blk": case "ver": case "reset": {
      const u = users.find((x) => x.id === b.id);
      if (!ADM || !u || u.rol === "admin") return E("Ruxsat yo‘q");
      if (a === "blk") u.blk = !u.blk; else if (a === "ver") u.ver = !u.ver;
      else { const p = String(b.parol || ""); if (p.length < 4) return E("Parol kamida 4 belgi"); u.parol = hash(p); }
      dirty.add("users"); break;
    }
    default: return E("Noma’lum amal. Sahifani Ctrl+F5 bilan yangilang");
  }

  const data = { users, orders, msgs, loc };
  for (const k of dirty) await S.setJSON(k, data[k]);

  // --- foydalanuvchi roliga qarab ko‘rinadigan ma’lumot ---
  const avg = {}; orders.forEach((o) => { if (o.did && o.rate) (avg[o.did] = avg[o.did] || []).push(o.rate); });
  let os = ADM ? orders : me.rol === "cust" ? orders.filter((o) => o.cid === me.id) : orders.filter((o) => o.st === "new" || o.did === me.id);
  if (!ADM && me.rol !== "cust") os = os.map((o) => { const c = { ...o }; delete c.pin; c.offers = (o.offers || []).filter((x) => x.did === me.id); return c; });
  const ids = new Set(os.filter((o) => ADM || o.cid === me.id || o.did === me.id).map((o) => o.id));
  const need = new Set([me.id]);
  os.forEach((o) => { need.add(o.cid); if (o.did) need.add(o.did); if (ADM || me.rol === "cust") (o.offers || []).forEach((x) => need.add(x.did)); });
  const pair = (u) => os.some((o) => o.did && ((o.cid === me.id && o.did === u.id) || (o.did === me.id && o.cid === u.id)));
  const us = users.filter((u) => ADM || need.has(u.id)).map((u) => {
    const r = avg[u.id], p = { id: u.id, ism: u.ism, fam: u.fam, rol: u.rol, fura: u.fura, raq: u.raq, sig: u.sig, ver: u.ver, avg: r ? r.reduce((x, y) => x + y, 0) / r.length : 0 };
    if (ADM || u.id === me.id || pair(u)) p.tel = u.tel;
    if (ADM || u.id === me.id) { p.login = u.login; p.yosh = u.yosh; p.t = u.t; p.blk = u.blk; }
    return p;
  });
  const lc = ADM ? loc : me.rol === "cust" ? Object.fromEntries(Object.entries(loc).filter(([id]) => os.some((o) => o.did === id && o.st === "taken"))) : {};
  return J({ tok: issue ? sign(me.id) : undefined, state: { me: me.id, users: us, orders: os, msgs: msgs.filter((m) => ids.has(m.oid)), loc: lc } });
};
