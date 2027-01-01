import postgres from "npm:postgres@3.4.7";
import { build } from "./offer.ts";

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, {
  max: 1,
  prepare: false,
  idle_timeout: 5,
  connect_timeout: 5,
  onnotice: () => {},
});
const secret = (name: string) => Deno.env.get("VITE_ZAPI_" + name)?.trim();

Deno.serve(async (req) => {
  const reply = (s: number, state: string) =>
    Response.json({ state }, { status: s });
  if (req.method !== "POST") return reply(405, "blocked");
  const ticket = req.headers.get("authorization")?.match(
    /^Bearer ([a-f0-9-]{36})$/,
  )?.[1];
  if (!ticket || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(ticket)) {
    return reply(401, "blocked");
  }
  try {
    // A single-use, five-minute ticket identifies a private, pre-authorized job.
    // The HTTP caller cannot supply a destination, text or offer.
    const [job] =
      await sql`update serra_alertas.jobs set state='claimed',ticket=null
      where ticket=${ticket}::uuid and created_at>now()-interval '5 minutes' and state='queued'
      returning id,offer`;
    if (!job) return reply(403, "blocked");
    const finish = async (state: string, code: number) => {
      await sql`update serra_alertas.jobs set state=${state} where id=${job.id}`;
      return reply(code, state);
    };
    const [config] =
      await sql`select phone,cep from serra_alertas.recipient where singleton`;
    const id = secret("INSTANCE_ID"),
      token = secret("INSTANCE_TOKEN"),
      client = secret("CLIENT_TOKEN");
    if (
      !id || !token || !client || !/^55[0-9]{11}$/.test(config?.phone ?? "")
    ) return finish("configuration_missing", 503);
    const probe = job.offer === null;
    const offer = probe ? null : build(job.offer, config.cep);
    if (!probe && !offer) return finish("rejected", 422);
    if (offer) {
      const accepted =
        await sql`insert into serra_alertas.sent (fingerprint) values (${offer.key})
        on conflict do nothing returning fingerprint`;
      if (!accepted.length) return finish("duplicate", 200);
    }
    const base = "https://api.z-api.io/instances/" + encodeURIComponent(id) +
      "/token/" + encodeURIComponent(token);
    try {
      const res = await fetch(base + (probe ? "/status" : "/send-text"), {
        method: probe ? "GET" : "POST",
        redirect: "error",
        signal: AbortSignal.timeout(9000),
        headers: { "Client-Token": client, "Content-Type": "application/json" },
        body: probe
          ? undefined
          : JSON.stringify({ phone: config.phone, message: offer!.message }),
      });
      const data = await res.json();
      if (!res.ok) {
        const reason = JSON.stringify(data).toLowerCase();
        const kind = /client.token|security token|token de seguran/.test(reason)
          ? "account" : /instance|instância/.test(reason) ? "instance" : "other";
        return finish("provider_http_" + res.status + "_" + kind, 502);
      }
      if (probe) {
        return data.connected === true
          ? finish("connected", 200)
          : finish(data.error ? "provider_error" : "disconnected", 503);
      }
      return !data.error && (data.messageId || data.zaapId)
        ? finish("accepted", 200)
        : finish("unconfirmed", 502);
    } catch {
      return finish("unconfirmed", 502);
    }
  } catch {
    return reply(503, "unavailable");
  }
});
