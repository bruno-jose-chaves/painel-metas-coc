// Porta de entrada das conversas com cliente.
// Entende o formato do Pigeon Post (eventType + content) e, para qualquer outro
// formato, cai no reconhecimento genérico. O corpo bruto é sempre guardado.
//
// O Pigeon desliga o webhook sozinho quando recebe erro. Isso aconteceu em
// 05/10, 28/10 e 23/11 (2, 6 e 16 dias sem evento) e a causa nunca ficou
// registrada. Agora toda falha nossa vai para public.webhook_falhas com o corpo
// inteiro, o Pigeon recebe 200 e o evento é regravado na próxima chamada que der
// certo. Só chave errada continua respondendo 401.
import { createClient } from "jsr:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const soDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

function normTel(t: unknown) {
  let d = soDigitos(t);
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10 && "6789".includes(d[2])) d = d.slice(0, 2) + "9" + d.slice(2);
  // Telefone brasileiro normalizado tem 10 ou 11 dígitos, e só. O limite frouxo
  // de ">= 10" deixava passar o número de protocolo da sessão do Pigeon
  // ("2026101900068", 13 dígitos), que ficou gravado como telefone em 2.395
  // eventos e quebrou em silêncio todo cruzamento de conversa com o CRM.
  return d.length === 10 || d.length === 11 ? d : null;
}

function achar(obj: unknown, nomes: string[], profundidade = 0): unknown {
  if (!obj || typeof obj !== "object" || profundidade > 6) return null;
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (nomes.includes(k.toLowerCase()) && v !== null && v !== "" && typeof v !== "object") return v;
  }
  for (const v of Object.values(obj as Record<string, unknown>)) {
    const achado = achar(v, nomes, profundidade + 1);
    if (achado !== null) return achado;
  }
  return null;
}

const texto = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v).trim();
  return s || null;
};

const quandoIso = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const d = new Date(isNaN(Number(v)) ? String(v) : Number(v));
  return isNaN(d.getTime()) ? null : d.toISOString();
};

// Mensagem enviada pela empresa: o cliente é o destinatário.
// Mensagem recebida: o cliente é o remetente.
const ENVIADA = new Set(["MESSAGE_SENT", "MESSAGE_UPDATED"]);

type Linha = Record<string, unknown>;

// Formato do Pigeon Post. Devolve null quando o corpo não é desse formato.
function lerPigeon(c: any, origem: string): Linha | null {
  if (!c || typeof c !== "object" || typeof c.eventType !== "string" || !("content" in c)) return null;
  const tipo: string = c.eventType;
  const d = c.content ?? {};
  const det = d.details ?? {};

  const mensagem = tipo.startsWith("MESSAGE");
  const cliente = mensagem ? (ENVIADA.has(tipo) ? det.to : det.from) : null;

  const tel = cliente
    ?? det.to ?? det.from
    ?? d.contact?.phone ?? d.contact?.number
    // O evento de etiqueta traz o telefone em "phonenumber", com o país
    // separado por barra vertical: "+55|4799293372".
    ?? d.phonenumber
    // O evento de sessão traz o telefone do contato aqui. "number", no Pigeon,
    // é o número de protocolo da sessão e fica fora da busca larga.
    ?? d.contactDetails?.phonenumber
    ?? achar(c, ["phone", "whatsapp", "telefone", "celular", "phonenumber"]);

  return {
    origem,
    evento: tipo,
    conversa_id: texto(d.sessionId ?? (tipo.startsWith("SESSION") ? d.id : null) ?? d.session?.id),
    contato_id: texto(d.contactId ?? d.contact?.id ?? d.session?.contactId),
    email_norm: texto(d.contact?.email ?? achar(c, ["email", "mail"]))?.toLowerCase() ?? null,
    telefone_norm: normTel(tel),
    nome: texto(d.contact?.name ?? d.name ?? d.session?.contact?.name),
    canal: texto(d.channelId ?? d.channel?.name ?? d.channel?.id ?? d.session?.channelId),
    direcao: mensagem ? (ENVIADA.has(tipo) ? "saida" : "entrada") : texto(d.direction),
    atendente: texto(d.userId ?? d.user?.id ?? d.assignedUserId ?? d.session?.userId),
    ocorrido_em: quandoIso(d.timestamp ?? d.createdAt ?? d.finishedAt ?? c.date),
    corpo: c,
  };
}

function lerGenerico(c: any, origem: string): Linha {
  const email = texto(achar(c, ["email", "e_mail", "mail"]))?.toLowerCase() ?? null;
  return {
    origem,
    evento: texto(achar(c, ["evento", "event", "event_type", "eventtype"])),
    conversa_id: texto(achar(c, ["conversa_id", "conversation_id", "chat_id", "ticket_id", "session_id", "sessionid"])),
    contato_id: texto(achar(c, ["contato_id", "contact_id", "contactid", "customer_id", "lead_id"])),
    email_norm: email,
    telefone_norm: normTel(
      c?.content?.contactDetails?.phonenumber
        ?? c?.contactDetails?.phonenumber
        ?? achar(c, ["telefone", "phone", "whatsapp", "from", "to", "celular", "phonenumber"]),
    ),
    nome: texto(achar(c, ["nome", "name", "contact_name", "pushname"])),
    canal: texto(achar(c, ["canal", "channel", "platform"])),
    direcao: texto(achar(c, ["direcao", "direction", "fromme", "is_from_me"])),
    atendente: texto(achar(c, ["atendente", "agent", "operator", "assigned_to", "userid"])),
    ocorrido_em: quandoIso(achar(c, ["ocorrido_em", "timestamp", "created_at", "createdat", "data", "date", "sent_at"])),
    corpo: c,
  };
}

function mapear(c: unknown, origem: string): Linha {
  return lerPigeon(c, origem) ?? lerGenerico(c, origem);
}

async function sha256(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function registrarFalha(f: Record<string, unknown>) {
  const { error } = await db.from("webhook_falhas").insert(f);
  return !error;
}

// Regrava o que ficou pendente. Roda depois de cada chamada que deu certo, então
// a fila esvazia sozinha assim que o banco volta. Evento que chegou quando a
// chave não pôde ser conferida só entra se o hash bater com a chave certa.
async function esvaziarPendentes(esperadaHash: string) {
  const { data: pend } = await db.from("webhook_falhas")
    .select("id, origem, etapa, corpo, chave_hash")
    .eq("situacao", "pendente").order("id").limit(50);
  for (const p of pend ?? []) {
    if (p.chave_hash && p.chave_hash !== esperadaHash) {
      await db.from("webhook_falhas").update({ situacao: "descartado", reprocessado_em: new Date().toISOString() }).eq("id", p.id);
      continue;
    }
    const lista = Array.isArray(p.corpo) ? p.corpo : [p.corpo];
    const { error } = await db.from("conversas_eventos").insert(lista.map((c) => mapear(c, p.origem ?? "pigeon-post")));
    if (error) break; // banco ainda com problema: tenta na próxima
    await db.from("webhook_falhas").update({ situacao: "reprocessado", reprocessado_em: new Date().toISOString() }).eq("id", p.id);
  }
}

const ok = (extra: Record<string, unknown> = {}) => Response.json({ ok: true, ...extra });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "content-type, x-chave-painel",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      },
    });
  }
  if (req.method !== "POST") return new Response("método não permitido", { status: 405 });

  const url = new URL(req.url);
  const origem = url.searchParams.get("origem") ?? "pigeon-post";
  const chave = url.searchParams.get("chave") ?? req.headers.get("x-chave-painel") ?? "";
  const bruto = await req.text();

  let corpo: unknown;
  try {
    corpo = JSON.parse(bruto);
  } catch {
    await registrarFalha({ origem, etapa: "corpo", motivo: "JSON inválido: " + bruto.slice(0, 500), situacao: "descartado" });
    return ok({ ignorado: "corpo inválido" });
  }

  try {
    const { data, error: eChave } = await db.rpc("credencial_obter", { p_servico: "webhook" });
    if (eChave) {
      // O banco não respondeu. Antes isto virava 401 e o Pigeon desligava o webhook.
      const salvo = await registrarFalha({ origem, etapa: "chave", motivo: eChave.message, corpo, chave_hash: await sha256(chave) });
      return salvo ? ok({ adiado: true }) : new Response("indisponível", { status: 503 });
    }
    const esperada = data?.[0]?.access_token;
    if (!esperada || chave !== esperada) {
      await registrarFalha({ origem, etapa: "chave", motivo: esperada ? "chave errada" : "chave do webhook não cadastrada", situacao: "descartado" });
      return new Response("não autorizado", { status: 401 });
    }

    const lista = Array.isArray(corpo) ? corpo : [corpo];
    const { error } = await db.from("conversas_eventos").insert(lista.map((c) => mapear(c, origem)));
    if (error) {
      const salvo = await registrarFalha({ origem, etapa: "gravacao", motivo: error.message, corpo });
      return salvo ? ok({ adiado: true }) : Response.json({ ok: false, erro: error.message }, { status: 500 });
    }

    await esvaziarPendentes(await sha256(esperada)).catch(() => {});
    return ok({ recebidos: lista.length });
  } catch (e) {
    const salvo = await registrarFalha({ origem, etapa: "excecao", motivo: String(e).slice(0, 1000), corpo, chave_hash: await sha256(chave) });
    return salvo ? ok({ adiado: true }) : new Response("erro", { status: 500 });
  }
});
