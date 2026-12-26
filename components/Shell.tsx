"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import Insights from "@/components/Insights";
import { TarjaFontes } from "@/components/Fontes";
import { limparFalhas, recarregarTudo, useFalhas } from "@/lib/erros";
import Indice from "@/components/Indice";
import Busca from "@/components/Busca";
import { areasDe, type Papel } from "@/lib/telas";
import { emCache } from "@/lib/cache";

// Cinco áreas, no caminho que a pergunta faz: como estamos hoje, como vai a
// campanha, quem está vendendo, de onde vem o lead, e o que é ajuste de
// sistema. A lista mora em lib/telas.ts, que é também o que a busca lê, para
// não existirem dois mapas do painel que podem discordar.

type Estado = "carregando" | "sem_sessao" | "nao_autorizado" | "ok";

export default function Shell({ children }: { children: (ctx: { admin: boolean; papel: Papel; session: Session }) => React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const [estado, setEstado] = useState<Estado>("carregando");
  const [session, setSession] = useState<Session | null>(null);
  const [admin, setAdmin] = useState(false);
  const [papel, setPapel] = useState<Papel>("leitor");
  const [menu, setMenu] = useState(false);
  // Quantas vezes a sessão voltou vazia em sequência. Tropeço de renovação de
  // token acontece, principalmente quando o computador dorme, e jogar a pessoa
  // para o login no primeiro tropeço é o que fazia o painel desconectar sozinho.
  const vazias = useRef(0);

  useEffect(() => {
    let vivo = true;

    async function checar(s: Session | null) {
      if (!vivo) return;
      if (!s) {
        vazias.current += 1;
        // Três tentativas de 600ms antes de desistir. Isso dá tempo de uma
        // renovação de token terminar, que é o que tropeça quando o computador
        // dorme, sem deixar quem não está logado preso numa tela de carregando.
        if (vazias.current >= 3) {
          setEstado("sem_sessao");
          router.replace("/login/");
          return;
        }
        setTimeout(async () => {
          if (!vivo) return;
          const { data } = await supabase.auth.getSession();
          checar(data.session);
        }, 600);
        return;
      }
      vazias.current = 0;
      setSession(s);
      // Trocar de aba remonta o Shell, e estas três perguntas eram refeitas
      // em toda navegação. Quem está logado e qual é o papel dele não muda no
      // meio da sessão: a chave inclui o usuário, então entrar com outra conta
      // não aproveita a resposta da anterior.
      const [{ data: aut }, { data: adm }, { data: pap }] = await emCache(
        "sessao:" + s.user.id, 300, () => Promise.all([
          supabase.rpc("is_autorizado"),
          supabase.rpc("is_admin"),
          supabase.rpc("meu_papel"),
        ]));
      if (!vivo) return;
      setAdmin(!!adm);
      // Papel desconhecido cai em leitor, que é o menos permissivo.
      setPapel((["admin", "comercial", "marketing", "leitor"] as Papel[]).includes(pap as Papel)
        ? (pap as Papel) : "leitor");
      setEstado(aut ? "ok" : "nao_autorizado");
    }

    supabase.auth.getSession().then(({ data }) => checar(data.session));

    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      // Renovação de token não é mudança de quem está logado: não refaz a
      // checagem toda, só guarda a sessão nova.
      if (evento === "TOKEN_REFRESHED" && s) { vazias.current = 0; setSession(s); return; }
      if (evento === "INITIAL_SESSION" && !s) return;
      checar(s);
    });

    // Ao voltar para a aba, confere a sessão em vez de esperar o próximo erro.
    const aoVoltar = () => {
      if (document.visibilityState !== "visible") return;
      supabase.auth.getSession().then(({ data }) => { if (data.session) { vazias.current = 0; setSession(data.session); } });
    };
    document.addEventListener("visibilitychange", aoVoltar);

    return () => {
      vivo = false;
      sub.subscription.unsubscribe();
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [router]);

  useEffect(() => { setMenu(false); limparFalhas(); }, [path]);

  // Modo compacto: esconde os textos que explicam cada quadro. Eles ajudam na
  // primeira semana e empurram o número para baixo no uso diário. A escolha
  // fica guardada neste navegador.
  const [compacto, setCompacto] = useState(false);
  useEffect(() => {
    try { setCompacto(localStorage.getItem("painel:compacto") === "1"); } catch { /* navegador sem armazenamento */ }
  }, []);
  useEffect(() => {
    document.documentElement.dataset.compacto = compacto ? "1" : "0";
  }, [compacto]);
  const alternarCompacto = () => setCompacto((v) => {
    try { localStorage.setItem("painel:compacto", v ? "0" : "1"); } catch { /* sem armazenamento */ }
    return !v;
  });
  const falhas = useFalhas();

  const sair = async () => { await supabase.auth.signOut(); router.replace("/login/"); };

  if (estado === "carregando" || estado === "sem_sessao")
    return <div className="centro"><span className="rotulo">Carregando</span></div>;

  if (estado === "nao_autorizado")
    return (
      <div className="centro"><div className="login">
        <div className="rotulo">Acesso não liberado</div>
        <h1>Quase lá.</h1>
        <p className="mudo">O e-mail <b>{session?.user.email}</b> ainda não está na lista de acesso do painel. Peça a liberação para a diretoria.</p>
        <button className="btn claro" onClick={sair}>Sair</button>
      </div></div>
    );

  const ativo = (href: string) =>
    href === "/" ? path === "/" : path === href || path + "/" === href;

  return (
    <>
      <header className="topo"><div className="topo-in">
        <a className="marca" href="/">COC <span>Metas</span></a>
        <button className="menu-botao" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
          {menu ? "×" : "≡"}
        </button>
        <nav className={"nav" + (menu ? " aberto" : "")}>
          {areasDe(papel).map((m) => (
            <a key={m.href} href={m.href} className={ativo(m.href) ? "ativo" : ""} title={m.oque}>
              {m.nome}
              <small>{m.oque}</small>
            </a>
          ))}
          <a href="/guia/" className={"so-gaveta" + (path.startsWith("/guia") ? " ativo" : "")}>
            Como usar<small>Por onde começar e o que cada área responde</small>
          </a>
          <button className="sair-gaveta" onClick={alternarCompacto}>{compacto ? "Mostrar textos" : "Esconder textos"}</button>
          <button className="sair-gaveta" onClick={sair}>Sair</button>
        </nav>
        {/* Era um "?" e ninguém entendia o que havia atrás. Agora diz o que é.
            Fica ao lado da estrela: um é o que fazer hoje, o outro é onde olhar. */}
        <Busca papel={papel} />
        <a className="como-usar" href="/guia/" title="Por onde começar no painel">Como usar</a>
        <button className="como-usar so-largo" onClick={alternarCompacto} aria-pressed={compacto}
          title={compacto ? "Mostrar os textos que explicam cada quadro" : "Esconder os textos que explicam cada quadro"}>
          {compacto ? "Mostrar textos" : "Esconder textos"}
        </button>
        <Insights />
        <button className="sair" onClick={sair}>Sair</button>
      </div></header>
      <TarjaFontes admin={admin} />
      {falhas > 0 && (
        <div className="aviso-erro" role="alert">
          <span>
            Não consegui carregar parte dos dados. O que aparece zerado ou em branco pode estar incompleto,
            não vazio.
          </span>
          <button onClick={recarregarTudo}>Tentar de novo</button>
        </div>
      )}
      <Indice />
      <main>{children({ admin, papel, session: session! })}</main>
    </>
  );
}
