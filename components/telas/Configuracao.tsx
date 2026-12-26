"use client";
import { useEffect, useState } from "react";
import { supabase, SUPABASE_URL } from "@/lib/supabase";
import Ajuda from "@/components/Ajuda";
import FilaManha from "@/components/FilaManha";
import Fontes from "@/components/Fontes";
import EtiquetasPigeon from "@/components/EtiquetasPigeon";
import Importacoes from "@/components/Importacoes";
import { dataHora, dataCurta, num } from "@/lib/formato";
import Esqueleto from "@/components/Esqueleto";

type Status = { servico: string; app_configurado: boolean; conectado: boolean; expira_em: string | null; atualizado_em: string | null };
type Sync = { id: number; fonte: string; terminado_em: string | null; lidas: number; importadas: number; rejeitadas: number; status: string };
type Usuario = { email: string; nome: string | null; papel: string };

// Quatro papéis. A lista mora aqui e no banco (o CHECK de usuarios_autorizados);
// antes o banco só aceitava leitor e admin, e por isso escolher comercial no
// seletor era rejeitado sem a tela dizer nada.
const PAPEIS: { id: string; nome: string; oque: string }[] = [
  { id: "comercial", nome: "Comercial", oque: "Meu painel, resumo, lançamentos e a fila do que está escapando" },
  { id: "marketing", nome: "Marketing", oque: "Resumo, campanha, marketing e qualidade do lead" },
  { id: "leitor", nome: "Leitor", oque: "Resumo, campanha e marketing, só para acompanhar" },
  { id: "admin", nome: "Diretoria", oque: "Tudo, e é o único papel que mexe em cadastro" },
];
const nomePapel = (p: string) => PAPEIS.find((x) => x.id === p)?.nome ?? p;
type Pedido = { email: string; nome: string | null; mensagem: string | null; criada_em: string; situacao: string };

const NOMES: Record<string, string> = { rd_crm: "RD Station CRM", rd_marketing: "RD Station Marketing", planilha: "Planilha Coc Online - Comercial" };
const ROTA: Record<string, string> = { rd_crm: "crm", rd_marketing: "marketing" };

type Cobertura = {
  de: string | null; ate: string | null;
  dias_cobertos: number; dias_faltando: number;
  buraco_de: string | null; buraco_ate: string | null;
};

function AppRD({ servico, status, recarregar }: { servico: "rd_crm" | "rd_marketing"; status?: Status; recarregar: () => void }) {
  const [cid, setCid] = useState("");
  const [sec, setSec] = useState("");
  const [msg, setMsg] = useState("");
  // Conectado, o formulário de credenciais só ocupava meia tela de campo vazio.
  // Fica recolhido atrás de um botão, que é o que se usa uma vez por ano.
  const [mexer, setMexer] = useState(false);
  const callback = `${SUPABASE_URL}/functions/v1/rd-oauth/${ROTA[servico]}/callback`;

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("rd_configurar_app", { p_servico: servico, p_client_id: cid.trim(), p_client_secret: sec.trim() });
    setMsg(error ? error.message : "Credenciais salvas.");
    if (!error) { setCid(""); setSec(""); recarregar(); }
  }
  async function conectar() {
    const { error } = await supabase.rpc("rd_iniciar_conexao", { p_servico: servico });
    if (error) { setMsg(error.message); return; }
    window.location.href = `${SUPABASE_URL}/functions/v1/rd-oauth/${ROTA[servico]}/iniciar`;
  }

  return (
    <div className="bloco">
      <div className="card-top">
        {/* O numero escrito a mao aqui dentro nao e secao: o codigo da secao quem
            da e o indice. Dois cartoes do mesmo bloco so precisam do nome. */}
        <div><h3 style={{ margin: "4px 0" }}>{NOMES[servico]}</h3></div>
        <span className={"selo " + (status?.conectado ? "no_ritmo" : "nao_iniciada")}>{status?.conectado ? "Conectado" : status?.app_configurado ? "App cadastrado" : "Pendente"}</span>
      </div>
      {status?.conectado && !mexer ? (
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <p className="mudo" style={{ margin: 0 }}>Conectado em {dataHora(status.atualizado_em)}.</p>
          <button type="button" className="btn claro" onClick={() => setMexer(true)}>Trocar credenciais ou reconectar</button>
        </div>
      ) : <>
      <p className="mudo">URL de callback para cadastrar no App Publisher do RD:</p>
      <code style={{ display: "block", wordBreak: "break-all", padding: 10, border: "1px solid var(--linha)", background: "var(--superficie)", fontSize: 13 }}>{callback}</code>
      <form onSubmit={salvar} style={{ marginTop: 16 }}>
        <label className="campo"><span className="rotulo">client_id</span><input value={cid} onChange={(e) => setCid(e.target.value)} required autoComplete="off" /></label>
        <label className="campo"><span className="rotulo">client_secret</span><input value={sec} onChange={(e) => setSec(e.target.value)} required type="password" autoComplete="off" /></label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn claro">Salvar credenciais</button>
          <button type="button" className="btn" onClick={conectar} disabled={!status?.app_configurado}>Conectar ao RD</button>
        </div>
      </form>
      {status?.conectado && <p className="mudo">Conectado em {dataHora(status.atualizado_em)}.</p>}
      </>}
      {msg && <div className="aviso">{msg}</div>}
    </div>
  );
}

export default function Configuracao({ admin }: { admin: boolean }) {
  const [status, setStatus] = useState<Status[]>([]);
  const [cobertura, setCobertura] = useState<Cobertura | null | false>(null);
  const [syncs, setSyncs] = useState<Sync[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [novo, setNovo] = useState({ email: "", nome: "", papel: "leitor", senha: "" });
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [n8n, setN8n] = useState({ url: "https://n8n.coconline.com.br", chave: "" });
  const [n8nMsg, setN8nMsg] = useState("");
  const [enderecoConversas, setEnderecoConversas] = useState("");
  const [pigeon, setPigeon] = useState({ url: "api.pigeon.runus.com.br", chave: "" });
  const [pigeonMsg, setPigeonMsg] = useState("");
  const [rascunho, setRascunho] = useState({ email: "", nome: "", papel: "leitor", senha: "" });
  const [retorno, setRetorno] = useState<{ tipo: string; msg: string } | null>(null);

  const carregar = () => {
    supabase.rpc("integracoes_status").then(({ data }) => setStatus((data as Status[]) ?? []));
    supabase.rpc("painel_cobertura_marketing")
      .then(({ data }) => setCobertura(((data as Cobertura[]) ?? [])[0] ?? false));
    supabase.from("sincronizacoes").select("*").order("id", { ascending: false }).limit(15).then(({ data }) => setSyncs((data as Sync[]) ?? []));
    supabase.from("usuarios_autorizados").select("email,nome,papel").order("email").then(({ data }) => setUsuarios((data as Usuario[]) ?? []));
    supabase.from("solicitacoes_acesso").select("email,nome,mensagem,criada_em,situacao")
      .eq("situacao", "pendente").order("criada_em", { ascending: false })
      .then(({ data }) => setPedidos((data as Pedido[]) ?? []));
  };
  useEffect(() => {
    carregar();
    const q = new URLSearchParams(window.location.search);
    if (q.get("rd") === "ok") setRetorno({ tipo: "ok", msg: `Conexão com o RD Station ${q.get("msg") === "crm" ? "CRM" : "Marketing"} concluída.` });
    if (q.get("rd") === "erro") setRetorno({ tipo: "erro", msg: q.get("msg") ?? "Não foi possível conectar." });
  }, []);

  async function adicionarSemSenha() {
    const { error } = await supabase.from("usuarios_autorizados").insert({ email: novo.email.trim().toLowerCase(), nome: novo.nome || null, papel: novo.papel });
    if (error) alert(error.message); else { setNovo({ email: "", nome: "", papel: "leitor", senha: "" }); carregar(); }
  }
  async function salvarPigeon(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("integracao_configurar", {
      p_servico: "pigeon", p_base_url: pigeon.url, p_token: pigeon.chave,
    });
    setPigeonMsg(error ? error.message : "Token guardado. Já consigo consultar o Pigeon Post.");
    if (!error) setPigeon({ ...pigeon, chave: "" });
  }

  async function mostrarEndereco() {
    const { data, error } = await supabase.rpc("endereco_conversas");
    if (error) { setN8nMsg(error.message); return; }
    setEnderecoConversas(String(data ?? ""));
  }

  async function salvarN8n(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.rpc("n8n_configurar", { p_base_url: n8n.url, p_chave: n8n.chave });
    setN8nMsg(error ? error.message : "Chave guardada. O painel já consegue ler o n8n.");
    if (!error) setN8n({ ...n8n, chave: "" });
  }

  async function chamarAdmin(corpo: Record<string, unknown>) {
    const { data: s } = await supabase.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/admin-usuarios`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${s.session?.access_token ?? ""}`,
      },
      body: JSON.stringify(corpo),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.erro) throw new Error(j.erro ?? "falha na operação");
    return j;
  }

  async function salvarEdicao(original: string) {
    try {
      if (rascunho.email && rascunho.email !== original) {
        await chamarAdmin({ acao: "trocar_email", email: original, email_novo: rascunho.email });
      }
      const alvo = rascunho.email || original;
      // Sem permissão, o banco não dá erro: só não altera nenhuma linha. Por
      // isso a conferência é pelo que voltou, não só pelo erro.
      const { data: mudou, error } = await supabase.from("usuarios_autorizados")
        .update({ nome: rascunho.nome || null, papel: rascunho.papel }).eq("email", alvo).select("email");
      if (error) throw new Error(error.message);
      if (!mudou?.length) throw new Error("Nada foi alterado: o usuário não foi encontrado ou falta permissão.");
      if (rascunho.senha) await chamarAdmin({ acao: "senha", email: alvo, senha: rascunho.senha });
      setEditando(null);
      setRascunho({ email: "", nome: "", papel: "leitor", senha: "" });
      carregar();
    } catch (e) {
      alert(String((e as Error).message));
    }
  }

  async function criarComSenha() {
    try {
      await chamarAdmin({ acao: "criar", email: novo.email, nome: novo.nome || null, papel: novo.papel, senha: novo.senha });
      setNovo({ email: "", nome: "", papel: "leitor", senha: "" });
      carregar();
      alert("Conta criada. Passe a senha para a pessoa e peça que troque depois de entrar.");
    } catch (e) {
      alert(String((e as Error).message));
    }
  }

  async function aprovar(email: string, papel: string) {
    const { error } = await supabase.rpc("aprovar_acesso", { p_email: email, p_papel: papel });
    if (error) alert(error.message); else carregar();
  }
  async function recusar(email: string) {
    const { data: mudou, error } = await supabase.from("solicitacoes_acesso")
      .update({ situacao: "recusada", respondida_em: new Date().toISOString() }).eq("email", email).select("email");
    if (error) alert(error.message);
    else if (!mudou?.length) alert("O pedido não foi recusado: ele não foi encontrado ou falta permissão.");
    else carregar();
  }
  async function remover(email: string) {
    if (!confirm(`Remover o acesso de ${email}?`)) return;
    // Antes o resultado era ignorado: a tela recarregava e parecia que tinha
    // dado certo mesmo quando a pessoa continuava com acesso.
    const { data: saiu, error } = await supabase.from("usuarios_autorizados").delete().eq("email", email).select("email");
    if (error) alert("O acesso não foi removido: " + error.message);
    else if (!saiu?.length) alert("O acesso não foi removido: o usuário não foi encontrado ou falta permissão.");
    carregar();
  }
  const st = (s: string) => status.find((x) => x.servico === s);

  return (
    <>
      <div className="rotulo">Configuração</div>
      <h1>Integrações e acessos</h1>
      {retorno && <div className={"aviso " + retorno.tipo}>{retorno.msg}</div>}

      {/* Ordem pelo uso: o que o admin olha toda semana (quem pediu acesso, quem
          entra, se o dado está em dia) vem antes da configuração técnica, que
          se mexe uma vez e fica. */}
      <h2><span className="idx" /> Pedidos de acesso</h2>
      <p className="nota">
        Quem pediu acesso ao painel e está esperando resposta. Enquanto o pedido não é aprovado, a pessoa
        consegue entrar e não vê dado nenhum.
        <Ajuda titulo="O que acontece ao aprovar"
          fontes={["Pedidos: a própria tela de login do painel",
                   "A liberação de dado é feita pelo banco, pela regra de autorização de cada tela"]}>
          Aprovar já define o papel: o botão que você clicar é o papel que a pessoa recebe. Dá para
          trocar depois no bloco <b>Quem acessa</b>. Negar um pedido não bloqueia a pessoa para sempre:
          ela pode pedir de novo.
        </Ajuda>
      </p>
      {!pedidos ? <Esqueleto /> : pedidos.length === 0 ? (
        <p className="mudo">Nenhum pedido esperando resposta.</p>
      ) : (
        <div className="bloco">
          <div className="rolar"><table className="tabela">
            <thead><tr><th>E-mail</th><th>Nome</th><th>Para quê</th><th>Quando</th>{admin && <th>Liberar</th>}</tr></thead>
            <tbody>{pedidos.map((p) => (
              <tr key={p.email}>
                <td>{p.email}</td>
                <td>{p.nome ?? "-"}</td>
                <td className="mudo">{p.mensagem ?? "-"}</td>
                <td className="num">{dataHora(p.criada_em)}</td>
                {admin && (
                  <td style={{ whiteSpace: "nowrap" }}>
                    {PAPEIS.map((x) => (
                      <button key={x.id} className="sair" title={x.oque}
                        onClick={() => aprovar(p.email, x.id)}>{x.nome}</button>
                    ))}{" "}
                    <button className="sair" onClick={() => recusar(p.email)}>Recusar</button>
                  </td>
                )}
              </tr>
            ))}</tbody>
          </table></div>
          {!admin && <p className="mudo">Somente administradores liberam acesso.</p>}
        </div>
      )}

      <h2><span className="idx" /> Quem acessa</h2>
      <p className="nota">
        Quem tem acesso ao painel e com qual papel. É o papel que decide o que a pessoa vê: comercial vê
        o painel dela e o resumo, diretoria vê tudo e pode mexer em cadastro.
        <Ajuda titulo="O que cada papel permite"
          fontes={["Usuários e papéis: cadastro do painel",
                   "A restrição é aplicada no banco, não só na tela",
                   "O papel comercial também é o que amarra a pessoa às vendas dela na planilha"]}>
          <b>Comercial</b> entra direto em Meu painel e vê resumo, lançamentos e a fila do que está
          escapando. Não enxerga o ranking com o nome dos colegas, a performance individual, os ajustes
          nem a comissão de outra pessoa. <b>Marketing</b> vê resumo, campanha, marketing e qualidade do
          lead, e não vê comissão de ninguém. <b>Leitor</b> é quem só acompanha: resumo, campanha e
          marketing. <b>Diretoria</b> vê tudo e é o único papel que aponta curso, cadastra campanha e
          mexe em meta. Para o papel comercial funcionar, o nome cadastrado aqui precisa ser igual ao que
          está na coluna Vendedor da planilha, senão a pessoa entra e não vê venda própria nenhuma.
          <b> Senha nova</b> gera uma senha temporária para entregar à pessoa.
        </Ajuda>
      </p>
      <div className="bloco">
        <div className="rolar"><table className="tabela">
          <thead>
            <tr><th>E-mail</th><th>Nome</th><th>Papel</th><th>Senha nova</th>{admin && <th></th>}</tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              editando === u.email ? (
                <tr key={u.email} className="destaque">
                  <td><input type="email" value={rascunho.email} style={{ width: 230 }}
                    onChange={(e) => setRascunho({ ...rascunho, email: e.target.value })} /></td>
                  <td><input value={rascunho.nome} style={{ width: 150 }}
                    onChange={(e) => setRascunho({ ...rascunho, nome: e.target.value })} /></td>
                  <td>
                    <select value={rascunho.papel} onChange={(e) => setRascunho({ ...rascunho, papel: e.target.value })}>
                      {PAPEIS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                    </select>
                  </td>
                  <td><input type="text" value={rascunho.senha} placeholder="deixe vazio para manter" style={{ width: 170 }}
                    onChange={(e) => setRascunho({ ...rascunho, senha: e.target.value })} /></td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="sair" onClick={() => salvarEdicao(u.email)}>Salvar</button>{" "}
                    <button className="sair" onClick={() => setEditando(null)}>Cancelar</button>
                  </td>
                </tr>
              ) : (
                <tr key={u.email}>
                  <td>{u.email}</td>
                  <td>{u.nome ?? "-"}</td>
                  <td>{nomePapel(u.papel)}</td>
                  <td className="mudo">-</td>
                  {admin && (
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="sair" onClick={() => {
                        setEditando(u.email);
                        setRascunho({ email: u.email, nome: u.nome ?? "", papel: u.papel, senha: "" });
                      }}>Editar</button>{" "}
                      <button className="sair" onClick={() => remover(u.email)}>Remover</button>
                    </td>
                  )}
                </tr>
              )
            ))}
          </tbody>
        </table></div>

        {admin && (
          <>
            <p className="rodape">
              Para liberar alguém, crie a conta já com uma senha e entregue essa senha à pessoa. É o caminho mais direto
              enquanto o envio de e-mail não estiver configurado em servidor próprio.
            </p>
            <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", marginTop: 8, alignItems: "end" }}>
              <label className="campo" style={{ margin: 0 }}><span className="rotulo">E-mail</span>
                <input type="email" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} /></label>
              <label className="campo" style={{ margin: 0 }}><span className="rotulo">Nome</span>
                <input value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} /></label>
              <label className="campo" style={{ margin: 0 }}><span className="rotulo">Papel</span>
                <select value={novo.papel} onChange={(e) => setNovo({ ...novo, papel: e.target.value })}
                  style={{ font: "inherit", padding: 10, border: "1px solid var(--tinta)" }}>
                  {PAPEIS.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
                </select></label>
              <label className="campo" style={{ margin: 0 }}><span className="rotulo">Senha inicial</span>
                <input value={novo.senha} onChange={(e) => setNovo({ ...novo, senha: e.target.value })} placeholder="mínimo 8" /></label>
              <button className="btn" onClick={criarComSenha} disabled={!novo.email || novo.senha.length < 8}>Criar conta</button>
            </div>
            <button className="btn claro" style={{ marginTop: 12 }} onClick={adicionarSemSenha} disabled={!novo.email}>
              Só liberar o e-mail, sem criar senha
            </button>
          </>
        )}
      </div>
      <Fontes />

      <h2><span className="idx" /> Planilha de vendas</h2>
      <p className="nota">
        O histórico de envios da planilha comercial, que é a fonte firme de toda venda do painel. Serve
        para saber se o último envio chegou e se alguma linha ficou de fora. O detalhe linha por linha
        está no bloco <b>Importação da planilha</b>, mais abaixo.
        <Ajuda titulo="O que cada coluna conta"
          fontes={["Registro de cada envio: tabela sincronizacoes",
                   "Quem envia: o Apps Script instalado dentro da própria planilha",
                   "Abas enviadas: toda aba chamada Vendas <ano>, do ano corrente em diante"]}>
          <b>Linhas</b> é tudo que veio da aba, inclusive linha de formatação vazia. <b>Importadas</b> é o
          que virou matrícula. <b>Rejeitadas</b> é linha com conteúdo que o painel não conseguiu ler, quase
          sempre data: essa é venda que existe na planilha e não existe no painel. Aba de ano fechado só é
          relida quando alguém roda a importação do histórico, então uma rejeição antiga pode ficar parada
          aqui mesmo depois de a planilha ter sido corrigida.
        </Ajuda>
      </p>
      <div className="bloco">
        <p style={{ marginTop: 0 }}>Envio automático a cada 15 minutos pelo script instalado na própria planilha.</p>
        <div className="rolar"><table className="tabela">
          <thead><tr><th>Fonte</th><th>Quando</th><th>Linhas</th><th>Importadas</th><th>Rejeitadas</th><th>Status</th></tr></thead>
          <tbody>
            {syncs.length === 0 && <tr><td colSpan={6} className="mudo">Nenhuma sincronização ainda.</td></tr>}
            {syncs.map((s) => (
              <tr key={s.id}><td>{(s.fonte ?? "").replace("planilha:", "")}</td><td className="num">{dataHora(s.terminado_em)}</td>
                <td className="num">{num(s.lidas)}</td><td className="num">{num(s.importadas)}</td><td className="num">{num(s.rejeitadas)}</td><td>{s.status}</td></tr>
            ))}
          </tbody>
        </table></div>
      </div>

      <Importacoes />

      <h2><span className="idx" /> RD Station</h2>
      <p className="nota">
        A conexão com o CRM e com o Marketing do RD Station, que é de onde vem lead, negociação, origem e
        conversão de formulário. Se um destes dois cair, as telas de Comercial e de Marketing param de
        receber dado novo e passam a mostrar a última foto.
        <Ajuda titulo="O que cada aplicativo alimenta"
          fontes={["RD Station CRM: negociações, etapas, responsáveis, motivos de perda e origem",
                   "RD Station Marketing: conversões de formulário, páginas, visitas e etiquetas",
                   "A autorização é por aplicativo e vence: renovar aqui não mexe em dado nenhum"]}>
          Os dois são aplicativos separados no RD e autorizam separado, então um pode estar conectado e o
          outro não. O token é renovado sozinho enquanto a conexão está de pé; quando ela cai de vez, o
          selo fica pendente e é preciso autorizar de novo aqui. Nenhum dado já importado se perde nisso.
        </Ajuda>
      </p>
      {admin ? (
        <>
          <AppRD servico="rd_crm" status={st("rd_crm")} recarregar={carregar} />
          <AppRD servico="rd_marketing" status={st("rd_marketing")} recarregar={carregar} />
        </>
      ) : <p className="mudo">Somente administradores configuram integrações.</p>}

      <h2><span className="idx" /> Pigeon Post</h2>
      <p className="nota">
        A conexão com o Pigeon, que é de onde vem toda conversa de WhatsApp: atendimento, tempo de
        resposta, quadro de horário e quem falou com quem. É a fonte mais frágil do painel, porque chega
        por webhook e não por busca.
        <Ajuda titulo="Por que o webhook pode cair calado"
          fontes={["Conversas, mensagens, atendente e etiquetas: Pigeon Post",
                   "Entrega: webhook do Pigeon chamando o painel a cada evento",
                   "Histórico importado a partir de 04/03/2026"]}>
          Como é o Pigeon que chama o painel, e não o contrário, quando a conexão cai não aparece erro:
          simplesmente param de chegar conversas, e a tela fica com a última foto como se o time tivesse
          parado de atender. Já aconteceu de ficar dez dias fora sem ninguém notar, e é por isso que a
          <b> Saúde das fontes</b>, acima, vigia o tempo desde o último evento recebido.
        </Ajuda>
      </p>
      <div className="bloco">
        <div className="card-top">
          <div><h3 style={{ margin: "4px 0" }}>Conversas com clientes</h3></div>
          <span className={"selo " + (st("pigeon")?.conectado ? "no_ritmo" : "nao_iniciada")}>
            {st("pigeon")?.conectado ? "Conectado" : "Pendente"}
          </span>
        </div>
        <p className="mudo">
          Token permanente do Pigeon Post, do tipo Bearer. Fica guardado no banco e não aparece mais na tela depois de
          salvo. A leitura é só de consulta: nada no painel envia mensagem nem altera conversa.
        </p>
        {admin ? (
          <form onSubmit={salvarPigeon} style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", marginTop: 12, alignItems: "end" }}>
            <label className="campo" style={{ margin: 0 }}><span className="rotulo">Endereço base</span>
              <input value={pigeon.url} onChange={(e) => setPigeon({ ...pigeon, url: e.target.value })} /></label>
            <label className="campo" style={{ margin: 0 }}><span className="rotulo">Token permanente</span>
              <input type="password" value={pigeon.chave} onChange={(e) => setPigeon({ ...pigeon, chave: e.target.value })}
                placeholder="pn_..." autoComplete="off" /></label>
            <button className="btn" disabled={!pigeon.chave}>Salvar token</button>
          </form>
        ) : <p className="mudo">Somente administradores configuram integrações.</p>}
        {pigeonMsg && <div className="aviso ok">{pigeonMsg}</div>}

        {admin && (
          <>
            <h3 style={{ fontSize: 15, margin: "24px 0 4px" }}>Endereço para receber as conversas</h3>
            <p className="mudo">
              Clique em Mostrar endereço e copie o que aparecer. Esse é o endereço do painel: é ele que vai no campo
              <b> Url</b> quando você cria um webhook no Pigeon Post, ou num nó HTTP Request do n8n no fim do fluxo,
              método POST, enviando o item inteiro. Ele guarda tudo que chegar, mesmo antes de a gente mapear os campos.
            </p>
            {enderecoConversas ? (
              <code style={{ display: "block", wordBreak: "break-all", padding: 10, border: "1px solid var(--linha)", background: "var(--superficie)", fontSize: 13 }}>
                {enderecoConversas}
              </code>
            ) : (
              <button className="btn claro" onClick={mostrarEndereco}>Mostrar endereço</button>
            )}
            {enderecoConversas && (
              <p className="mudo">Esse endereço contém a chave de acesso. Trate como senha e não publique.</p>
            )}
          </>
        )}
      </div>

      <EtiquetasPigeon admin={admin} />

      <h2><span className="idx" /> n8n</h2>
      <p className="nota">
        O automatizador que dispara as mensagens do painel para o time no WhatsApp. É por ele que a fila
        do painel chega em quem precisa trabalhar ela.
        <Ajuda titulo="O que passa pelo n8n"
          fontes={["Mensagem da fila de manhã e consolidado das 20h: montados pelo painel",
                   "Entrega no WhatsApp: n8n, usando o número da casa",
                   "A fila é a mesma de Comercial, O que está escapando"]}>
          O painel monta o texto e o n8n entrega. Se o n8n estiver fora, o painel continua certo e as
          mensagens simplesmente não saem, sem erro visível para o time. Por isso vale conferir aqui
          quando alguém disser que parou de receber a fila.
        </Ajuda>
      </p>
      <div className="bloco">
        <div className="card-top">
          <div><h3 style={{ margin: "4px 0" }}>Automações do n8n</h3></div>
          <span className={"selo " + (st("n8n")?.conectado ? "no_ritmo" : "nao_iniciada")}>
            {st("n8n")?.conectado ? "Conectado" : "Pendente"}
          </span>
        </div>
        <p className="mudo">
          A chave de API fica guardada no banco e nunca aparece na tela depois de salva. Ela é só de leitura do lado do
          painel: nada aqui dispara ou altera fluxo seu. No n8n, a chave se cria em Settings e depois n8n API.
        </p>
        {admin ? (
          <form onSubmit={salvarN8n} style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", marginTop: 12, alignItems: "end" }}>
            <label className="campo" style={{ margin: 0 }}><span className="rotulo">Endereço</span>
              <input value={n8n.url} onChange={(e) => setN8n({ ...n8n, url: e.target.value })} /></label>
            <label className="campo" style={{ margin: 0 }}><span className="rotulo">Chave de API</span>
              <input type="password" value={n8n.chave} onChange={(e) => setN8n({ ...n8n, chave: e.target.value })}
                placeholder="cole aqui" autoComplete="off" /></label>
            <button className="btn" disabled={!n8n.chave}>Salvar chave</button>
          </form>
        ) : <p className="mudo">Somente administradores configuram integrações.</p>}
        {n8nMsg && <div className="aviso ok">{n8nMsg}</div>}

      </div>

      <FilaManha admin={admin} />

      <h2><span className="idx" /> Cobertura do RD Marketing</h2>
      <p className="nota">
        Quais dias de conversão do RD Marketing já foram buscados. Serve para não ler buraco de busca
        como queda de captação: dia que não foi buscado aparece como zero em toda tela de marketing.
        <Ajuda titulo="Por que isso importa"
          fontes={["Dias já buscados do RD Marketing",
                   "Conversões de formulário do RD Marketing"]}>
          Um buraco aqui faz todo número de captação do período ficar por baixo, sem erro visível em lugar
          nenhum. Por isso a cobertura é acompanhada dia a dia e o buraco vira aviso na estrela.
        </Ajuda>
      </p>
      {cobertura === null ? <Esqueleto /> : cobertura === false ? (
        <p className="mudo">Nenhum dia de conversão buscado ainda.</p>
      ) : (
        <div className="faixa">
          <div>
            <div className="rotulo">Dias cobertos</div>
            <div className="valor num">{num(cobertura.dias_cobertos)}</div>
            <div className="mudo num">{dataCurta(cobertura.de)} a {dataCurta(cobertura.ate)}</div>
          </div>
          <div>
            <div className="rotulo">Dias na fila</div>
            <div className="valor num">{num(cobertura.dias_faltando)}</div>
            <div className="mudo">
              {Number(cobertura.dias_faltando) === 0
                ? "nada faltando"
                : "a importação busca 25 por volta, a cada cinco minutos"}
            </div>
          </div>
          {Number(cobertura.dias_faltando) > 0 && (
            <div>
              <div className="rotulo">Mais recente faltando</div>
              <div className="valor num">{dataCurta(cobertura.buraco_ate)}</div>
              <div className="mudo">a fila começa pelo mais novo</div>
            </div>
          )}
        </div>
      )}

    </>
  );
}
