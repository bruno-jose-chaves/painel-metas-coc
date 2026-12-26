"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import Ajuda from "@/components/Ajuda";
import { brl, num, dataCurta } from "@/lib/formato";
import Esqueleto from "@/components/Esqueleto";

type Campanha = {
  id: string; nome: string; produto_id: string; inicio: string; fim: string;
  meta_ativa: number; mercado_candidatos: number | null; vendas_desde: string | null;
  regra_curso: string | null; ativa: boolean;
};
type Produto = { id: string; nome: string };
type Turma = {
  id: string; produto_id: string; produto: string; ano: number; semestre: number | null;
  nome: string; venda_de: string; venda_ate: string; alunos: number; faturamento: number;
};
type Meta = { nivel: number; alunos: number; faturamento: number };
type Fase = {
  ordem: number; nome: string; inicio: string; fim: string;
  preco: number; meta_alunos: number; bonus: string | null;
};

const vazia = (): Campanha => ({
  id: "", nome: "", produto_id: "metodo-acafe", inicio: "", fim: "",
  meta_ativa: 2, mercado_candidatos: null, vendas_desde: null, regra_curso: null, ativa: true,
});
const metasVazias = (): Meta[] => [0, 1, 2, 3].map((nivel) => ({ nivel, alunos: 0, faturamento: 0 }));
const faseVazia = (ordem: number): Fase =>
  ({ ordem, nome: "", inicio: "", fim: "", preco: 0, meta_alunos: 0, bonus: null });

export default function Cadastro({ admin }: { admin: boolean }) {
  const [lista, setLista] = useState<Campanha[] | null>(null);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [sel, setSel] = useState<string>("");
  const [c, setC] = useState<Campanha>(vazia());
  const [metas, setMetas] = useState<Meta[]>(metasVazias());
  const [fases, setFases] = useState<Fase[]>([]);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [turmas, setTurmas] = useState<Turma[] | null>(null);

  const carregar = () => {
    supabase.from("campanhas").select("*").order("inicio", { ascending: false })
      .then(({ data }) => setLista((data as Campanha[]) ?? []));
    supabase.from("produtos").select("id,nome").order("ordem")
      .then(({ data }) => setProdutos((data as Produto[]) ?? []));
    supabase.rpc("painel_turmas", { p_so_com_venda: true })
      .then(({ data }) => setTurmas((data as Turma[]) ?? []));
  };
  useEffect(carregar, []);

  // Trocar de campanha duas vezes seguidas dispara duas leituras; só a da
  // última escolha pode preencher o formulário.
  const pedido = useRef(0);
  async function abrir(id: string) {
    const meu = ++pedido.current;
    setSel(id); setAviso(null);
    if (!id) { setC(vazia()); setMetas(metasVazias()); setFases([]); return; }
    const atual = lista?.find((x) => x.id === id);
    if (atual) setC({ ...atual });
    const [{ data: m }, { data: f }] = await Promise.all([
      supabase.from("metas").select("nivel,alunos,faturamento").eq("campanha_id", id).order("nivel"),
      supabase.from("fases").select("ordem,nome,inicio,fim,preco,meta_alunos,bonus").eq("campanha_id", id).order("ordem"),
    ]);
    if (meu !== pedido.current) return;
    const base = metasVazias();
    for (const linha of (m as Meta[]) ?? []) base[linha.nivel] = linha;
    setMetas(base);
    setFases((f as Fase[]) ?? []);
  }

  async function salvar() {
    if (!c.id.trim() || !c.nome.trim() || !c.inicio || !c.fim) {
      setAviso({ tipo: "erro", texto: "Preencha código, nome e as duas datas." });
      return;
    }
    setOcupado(true); setAviso(null);
    const campanha = {
      ...c,
      id: c.id.trim(),
      mercado_candidatos: c.mercado_candidatos || null,
      vendas_desde: c.vendas_desde || null,
      regra_curso: c.regra_curso?.trim() || null,
    };
    // Campanha, metas e escada são gravadas numa transação só, no banco. Antes
    // eram quatro chamadas separadas: se a das fases falhasse depois de apagar a
    // escada antiga, a campanha ficava sem preço nenhum.
    const { error } = await supabase.rpc("salvar_campanha", {
      p_campanha: campanha,
      p_metas: metas,
      p_fases: fases.map((f) => ({ ...f, bonus: f.bonus || null })),
    });
    if (error) {
      setOcupado(false);
      setAviso({ tipo: "erro", texto: "Nada foi salvo. " + error.message });
      return;
    }
    setOcupado(false);
    setAviso({ tipo: "ok", texto: "Campanha salva." });
    carregar();
    setSel(campanha.id);
  }

  const somaFases = fases.reduce((s, f) => s + Number(f.meta_alunos || 0), 0);
  const metaAtiva = metas[c.meta_ativa];

  if (!admin) return <p className="mudo">Somente administradores editam campanhas.</p>;
  if (!lista) return <Esqueleto />;

  return (
    <>
      <div className="rotulo">Campanhas</div>
      <h1>Cadastro de campanhas</h1>

      <div className="filtros">
        <label>
          <span className="rotulo">Campanha</span>
          <select value={sel} onChange={(e) => abrir(e.target.value)}>
            <option value="">Nova campanha</option>
            {lista.map((x) => (
              <option key={x.id} value={x.id}>{x.nome}{x.ativa ? "" : " (desligada)"}</option>
            ))}
          </select>
        </label>
        <button className="btn" disabled={ocupado} onClick={salvar} style={{ marginLeft: "auto" }}>
          {ocupado ? "Salvando" : "Salvar"}
        </button>
      </div>
      {aviso && <div className={"aviso " + aviso.tipo}>{aviso.texto}</div>}

      <h2><span className="idx" /> Dados da campanha</h2>
      <p className="nota">
        A identidade da campanha: código, nome, produto e a janela de venda. É o que o resto do painel usa
        para saber qual matrícula pertence a ela, então errar a janela aqui tira venda de dentro da
        campanha em todas as telas.
        <Ajuda titulo="O que cada campo manda"
          fontes={["Tabela campanhas, no banco do painel",
                   "Produto: tabela produtos, mantida no bloco Cursos e nomes",
                   "A janela de venda é o que decide a qual campanha uma matrícula pertence"]}>
          <b>Código</b> é o identificador fixo, não muda depois de criado, e é por ele que as regras de
          captação apontam. <b>Produto</b> amarra a campanha ao curso, e é ele que liga a campanha à
          edição do ano anterior para projeção e comparação. <b>Venda de</b> e <b>até</b> são a janela:
          matrícula fora dela não entra na campanha, mesmo sendo do mesmo curso. Venda que chega depois do
          fim ganha um prazo de carência de 90 dias para ainda cair na campanha, para matrícula atrasada
          não ficar órfã.
        </Ajuda>
      </p>
      <div className="bloco" style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Código</span>
          <input value={c.id} disabled={!!sel} onChange={(e) => setC({ ...c, id: e.target.value })} placeholder="semi-2027-1" />
        </label>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Nome</span>
          <input value={c.nome} onChange={(e) => setC({ ...c, nome: e.target.value })} placeholder="Semi Extensivo 1º/2027" />
        </label>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Produto</span>
          <select value={c.produto_id} onChange={(e) => setC({ ...c, produto_id: e.target.value })}>
            {produtos.map((p) => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </label>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Primeiro dia de venda</span>
          <input type="date" value={c.inicio} onChange={(e) => setC({ ...c, inicio: e.target.value })} />
        </label>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Último dia de venda</span>
          <input type="date" value={c.fim} onChange={(e) => setC({ ...c, fim: e.target.value })} />
        </label>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Meta ativa</span>
          <select value={c.meta_ativa} onChange={(e) => setC({ ...c, meta_ativa: Number(e.target.value) })}>
            {[0, 1, 2, 3].map((n) => <option key={n} value={n}>Meta {n}</option>)}
          </select>
        </label>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Mercado (candidatos)</span>
          <input type="number" value={c.mercado_candidatos ?? ""} onChange={(e) => setC({ ...c, mercado_candidatos: e.target.value ? Number(e.target.value) : null })} />
        </label>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Contar vendas desde</span>
          <input type="date" value={c.vendas_desde ?? ""} onChange={(e) => setC({ ...c, vendas_desde: e.target.value || null })} />
        </label>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Regra do curso</span>
          <input value={c.regra_curso ?? ""} onChange={(e) => setC({ ...c, regra_curso: e.target.value })} placeholder="acaf.*/\\s*2" />
        </label>
        <label className="campo" style={{ margin: 0 }}><span className="rotulo">Situação</span>
          <select value={c.ativa ? "1" : "0"} onChange={(e) => setC({ ...c, ativa: e.target.value === "1" })}>
            <option value="1">Ligada</option><option value="0">Desligada</option>
          </select>
        </label>
      </div>
      <p className="mudo">
        O último dia de venda é uma semana depois do início das aulas. A regra do curso diz quais linhas da planilha
        pertencem a esta campanha, comparando com o nome do curso; em branco, vale a regra do produto.
      </p>

      <h2><span className="idx" /> Metas</h2>
      <p className="nota">
        As quatro metas da campanha, de 0 a 3, em aluno e em faturamento. São elas que desenham as barras
        e os selos em todo o painel, e é a meta ativa que vale para cobrança.
        <Ajuda titulo="O que é ticket implícito, e qual meta vale"
          fontes={["Tabela metas, ligada à campanha",
                   "Regra da casa: Meta 0 é repetir o ano anterior e Meta 3 é crescer 40%",
                   "Ticket implícito é calculado, não digitado: faturamento dividido por alunos"]}>
          <b>Ticket implícito</b> é o que a meta está assumindo de ticket médio sem dizer: se ele sair
          muito acima do ticket real do curso, a meta de faturamento não fecha com a de aluno e uma das
          duas vai estourar. É a conferência mais útil desta tela. A <b>meta ativa</b> é escolhida no
          bloco acima e é a única que o painel usa para medir ritmo; as outras ficam para o bloco de
          cenários e para o cálculo de bônus.
        </Ajuda>
      </p>
      <div className="rolar">
        <table className="tabela">
          <thead><tr><th>Nível</th><th className="n">Alunos</th><th className="n">Faturamento</th><th className="n">Ticket implícito</th></tr></thead>
          <tbody>
            {metas.map((m, i) => (
              <tr key={m.nivel} className={m.nivel === c.meta_ativa ? "destaque" : undefined}>
                <td><b>Meta {m.nivel}</b>{m.nivel === c.meta_ativa && <div className="rotulo">Ativa</div>}</td>
                <td className="n">
                  <input type="number" value={m.alunos} style={{ width: 110, textAlign: "right" }}
                    onChange={(e) => { const v = [...metas]; v[i] = { ...m, alunos: Number(e.target.value) }; setMetas(v); }} />
                </td>
                <td className="n">
                  <input type="number" step="0.01" value={m.faturamento} style={{ width: 140, textAlign: "right" }}
                    onChange={(e) => { const v = [...metas]; v[i] = { ...m, faturamento: Number(e.target.value) }; setMetas(v); }} />
                </td>
                <td className="n">{m.alunos > 0 ? brl(m.faturamento / m.alunos) : "-"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2><span className="idx" /> Fases e escada de preço</h2>
      <p className="nota">
        Como a meta da campanha é distribuída no tempo, fase por fase, com o preço de cada uma. É daqui
        que sai o <b>esperado hoje</b> de toda barra do painel, então fase mal distribuída faz campanha
        saudável parecer atrasada.
        <Ajuda titulo="Como as fases viram o esperado de hoje"
          fontes={["Tabela fases, ligada à campanha",
                   "O esperado de hoje é a soma das metas das fases já encerradas mais a parte corrida da fase atual",
                   "A meta ajustada de cada fase é calculada na tela da campanha, não aqui"]}>
          A soma das metas de aluno das fases deve fechar com a meta ativa da campanha: se não fechar, o
          esperado de hoje nunca chega na meta e a campanha aparece eternamente adiantada ou atrasada.
          Fase sem data de fim é tratada como aberta até a fase seguinte começar. O <b>bônus</b> é o
          brinde ou vantagem daquela fase, texto livre, e serve para o comercial saber o que oferecer.
        </Ajuda>
      </p>
      <div className="rolar">
        <table className="tabela">
          <thead>
            <tr><th>#</th><th>Nome</th><th>Início</th><th>Fim</th><th className="n">Preço</th><th className="n">Meta de alunos</th><th>Bônus</th><th /></tr>
          </thead>
          <tbody>
            {fases.map((f, i) => (
              <tr key={i}>
                <td className="num mudo">{i + 1}</td>
                <td><input value={f.nome} style={{ width: 170 }} onChange={(e) => { const v = [...fases]; v[i] = { ...f, nome: e.target.value }; setFases(v); }} /></td>
                <td><input type="date" value={f.inicio} onChange={(e) => { const v = [...fases]; v[i] = { ...f, inicio: e.target.value }; setFases(v); }} /></td>
                <td><input type="date" value={f.fim} onChange={(e) => { const v = [...fases]; v[i] = { ...f, fim: e.target.value }; setFases(v); }} /></td>
                <td className="n"><input type="number" step="0.01" value={f.preco} style={{ width: 100, textAlign: "right" }} onChange={(e) => { const v = [...fases]; v[i] = { ...f, preco: Number(e.target.value) }; setFases(v); }} /></td>
                <td className="n"><input type="number" value={f.meta_alunos} style={{ width: 90, textAlign: "right" }} onChange={(e) => { const v = [...fases]; v[i] = { ...f, meta_alunos: Number(e.target.value) }; setFases(v); }} /></td>
                <td><input value={f.bonus ?? ""} style={{ width: 180 }} onChange={(e) => { const v = [...fases]; v[i] = { ...f, bonus: e.target.value }; setFases(v); }} /></td>
                <td><button className="sair" onClick={() => setFases(fases.filter((_, j) => j !== i))}>Remover</button></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={5}>Soma das fases</td>
              <td className="n">{num(somaFases)}</td>
              <td colSpan={2} className="mudo">
                {metaAtiva && somaFases !== metaAtiva.alunos
                  ? `difere da Meta ${c.meta_ativa} (${num(metaAtiva.alunos)})`
                  : "bate com a meta ativa"}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <button className="btn claro" style={{ marginTop: 12 }} onClick={() => setFases([...fases, faseVazia(fases.length + 1)])}>
        Adicionar fase
      </button>

      <h2><span className="idx" /> Turmas por ano</h2>
      <p className="nota">
        A lista de turmas que existem, ano por ano. Turma é o produto de um ano específico: Semi
        Extensivo é produto, Semi Extensivo 2026/2 é turma. É a turma que permite comparar o mesmo curso
        entre anos, e é a janela de venda dela que decide a qual turma uma matrícula pertence.
        <Ajuda titulo="Para que serve a turma"
          fontes={["Tabela turmas, semeada de 2021 a 2027",
                   "Janela de venda derivada da sazonalidade real das vendas de 2021 a 2025"]}>
          É o que permite comparar o mesmo curso entre anos e apontar uma regra de captação para o ano certo.
          A janela de venda de cada turma é o que decide a qual delas uma matrícula pertence.
        </Ajuda>
      </p>
      {!turmas ? <Esqueleto /> : turmas.length === 0 ? (
        <p className="mudo">Nenhuma turma com venda registrada.</p>
      ) : (
        <div className="rolar">
          <table className="tabela">
            <thead>
              <tr>
                <th>Turma</th><th>Produto</th><th>Janela de venda</th>
                <th className="n">Alunos</th><th className="n">Faturamento</th>
              </tr>
            </thead>
            <tbody>
              {turmas.map((t) => (
                <tr key={t.id}>
                  <td><b>{t.nome}</b></td>
                  <td className="mudo">{t.produto}</td>
                  <td className="mudo num">{dataCurta(t.venda_de)} a {dataCurta(t.venda_ate)}</td>
                  <td className="n">{num(t.alunos)}</td>
                  <td className="n">{brl(t.faturamento)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2><span className="idx" /> Campanhas cadastradas</h2>
      <p className="nota">
        Todas as campanhas que existem no painel, para conferir se falta alguma e se as janelas não estão
        se sobrepondo. Campanha que não está aqui não tem cartão, nem meta, nem projeção em tela nenhuma.
        <Ajuda titulo="O que a situação quer dizer"
          fontes={["Tabela campanhas, no banco do painel",
                   "A situação é calculada pela data de hoje contra a janela de venda e o ritmo"]}>
          <b>Não iniciada</b> é campanha cuja janela de venda ainda não abriu, <b>encerrada</b> é a que já
          fechou, e as três do meio comparam realizado com esperado hoje. Duas campanhas do mesmo produto
          com janelas que se cruzam fazem a mesma matrícula ser disputada: a primeira cuja janela contém a
          data da venda ganha, então vale conferir aqui antes de cadastrar turma nova.
        </Ajuda>
      </p>
      <div className="rolar">
        <table className="tabela">
          <thead><tr><th>Nome</th><th>Produto</th><th>Venda</th><th className="n">Meta ativa</th><th>Situação</th></tr></thead>
          <tbody>
            {lista.map((x) => (
              // A lista era só leitura: para editar, era preciso achar a mesma
              // campanha no seletor lá em cima. Agora a linha abre a campanha.
              <tr key={x.id} className={"abre" + (sel === x.id ? " selecionada" : "")} tabIndex={0}
                title="Abrir esta campanha para editar"
                onClick={() => { abrir(x.id); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                onKeyDown={(e) => { if (e.key === "Enter") { abrir(x.id); window.scrollTo({ top: 0, behavior: "smooth" }); } }}>
                <td><b>{x.nome}</b><div className="rotulo">{x.id}</div></td>
                <td className="mudo">{produtos.find((p) => p.id === x.produto_id)?.nome ?? x.produto_id}</td>
                <td className="num">{dataCurta(x.inicio)} a {dataCurta(x.fim)}</td>
                <td className="n">Meta {x.meta_ativa}</td>
                <td>{x.ativa ? "Ligada" : "Desligada"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
