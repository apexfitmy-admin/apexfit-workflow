// APEXFIT push notifications (Supabase Edge Function "push").
// Called by a Database Webhook on public.docs (insert + update). Sends a phone/desktop
// notification to the staff who must act on a job. VAPID keys are generated on the first
// run and kept in docs 'sys/vapid' (no client can read 'sys'); the public key is copied to
// 'config/vapid' so the app can subscribe. No secrets need to be set by hand.
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

function adminKey() { try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); const v = k.default || Object.values(k)[0]; if (v) return String(v); } catch (_) { /* fall back */ } return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!; }
const sb = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), { auth: { persistSession: false } });
const ROLE: Record<string, string> = { mockup: "DESIGNER", semak_mockup: "SALES", jobsheet: "SALES", akaun: "ACCOUNT", artwork: "DESIGNER", semak_artwork: "SALES", pola: "OPERATION", produksi: "LOGISTICS", delivery: "LOGISTICS" };
const TXT: Record<string, string> = { mockup: "Designer Drafting", semak_mockup: "Mockup Review", jobsheet: "Fill & Submit Jobsheet", akaun: "Payment Check", artwork: "Designer Artwork", semak_artwork: "Artwork Review", pola: "Arrange Files", produksi: "Waiting For Print", delivery: "Delivery" };
const up = (s: unknown) => String(s ?? "").trim().toUpperCase();

async function getDoc(path: string) { const { data } = await sb.from("docs").select("data").eq("path", path).maybeSingle(); return data?.data ?? null; }
async function setDoc(path: string, d: unknown) { await sb.from("docs").upsert({ path, data: d, updated_at: new Date().toISOString() }); }
async function vapid() {
  let v = await getDoc("sys/vapid");
  if (!v?.pub || !v?.priv) { const k = webpush.generateVAPIDKeys(); v = { pub: k.publicKey, priv: k.privateKey, at: Date.now() }; await setDoc("sys/vapid", v); }
  const c = await getDoc("config/vapid"); if (c?.pub !== v.pub) await setDoc("config/vapid", { pub: v.pub });
  return v as { pub: string; priv: string };
}

type Tgt = { role?: string[]; name?: string; uid?: string };
function notes(n: any, o: any) {
  const out: { t: Tgt; title: string; body: string }[] = [];
  const job = (n.jobName || n.code || "Job") + (n.code ? " · " + n.code : "");
  const sales = (): Tgt => n.agentUid ? { uid: n.agentUid } : { name: up(n.salesName) };
  if ((!o || o.stage !== n.stage) && ROLE[n.stage]) {
    const r = ROLE[n.stage];
    const t: Tgt = r === "DESIGNER" ? (n.designer ? { name: up(n.designer) } : { role: ["DESIGNER"] }) : r === "SALES" ? sales() : r === "ACCOUNT" ? { role: ["ACCOUNT", "ADMIN", "OWNER"] } : { role: [r] };
    out.push({ t, title: "New Task: " + TXT[n.stage], body: job });
  } else if (o && n.designer && up(o.designer) !== up(n.designer) && (n.stage === "mockup" || n.stage === "artwork")) {
    out.push({ t: { name: up(n.designer) }, title: "Job Assigned To You", body: job });
  }
  if (n.payChk === "PENDING" && o?.payChk !== "PENDING" && n.stage !== "akaun") out.push({ t: { role: ["ACCOUNT", "ADMIN", "OWNER"] }, title: "Verify Payment", body: job });
  if (n.payChk === "REJ" && o?.payChk !== "REJ") out.push({ t: sales(), title: "Payment Rejected", body: job });
  return out;
}

Deno.serve(async (req) => {
  try {
    const v = await vapid();
    if (req.method !== "POST") return new Response(JSON.stringify({ ok: true, pub: v.pub }), { headers: { "content-type": "application/json" } });
    const p = await req.json().catch(() => ({}));
    const rec = p.record, old = p.old_record;
    if (!rec || rec.coll !== "jobs" || p.type === "DELETE") return new Response("skip");
    // Only trust the webhook payload if it matches what is really in the database now.
    const cur = await getDoc(rec.path); const nd = rec.data || {};
    if (!cur || cur.stage !== nd.stage || (cur.payChk || "") !== (nd.payChk || "") || up(cur.designer) !== up(nd.designer)) return new Response("stale");
    const list = notes(rec.data || {}, old?.data || null);
    if (!list.length) return new Response("none");
    const n = rec.data || {}, actor = up((n.history || []).slice(-1)[0]?.who);
    const members = (await getDoc("config/roles"))?.members || {};
    const { data: subs } = await sb.from("docs").select("path,data").eq("coll", "push");
    webpush.setVapidDetails("https://apexfit-workflow.vercel.app", v.pub, v.priv);
    let sent = 0;
    for (const s of subs || []) {
      const d = s.data || {}, m = members[d.uid] || {}, role = m.role || (d.owner ? "OWNER" : ""), name = up(m.name);
      if (!role || !d.sub) continue;
      for (const x of list) {
        const t = x.t;
        const hit = t.uid ? d.uid === t.uid : t.name ? name === t.name : (t.role || []).includes(role);
        if (!hit || (name && name === actor && !t.uid)) continue;
        try { await webpush.sendNotification(d.sub, JSON.stringify({ title: x.title, body: x.body, url: "/", tag: rec.path + x.title })); sent++; }
        catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from("docs").delete().eq("path", s.path); }
      }
    }
    return new Response("sent " + sent);
  } catch (e) { return new Response("error " + (e as Error).message, { status: 500 }); }
});
