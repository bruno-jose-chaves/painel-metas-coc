"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useUltima } from "@/lib/consulta";
import { buscarCampanhas, buscarUltimaSync } from "@/lib/campanhas";
import Ajuda from "@/components/Ajuda";
import Acompanhando from "@/components/Acompanhando";
import { useIndicadores } from "@/lib/indicadores";
import Detalhe, { type Recorte } from "@/components/Detalhe";
import { useAtualizacao, horaCurta } from "@/lib/atualizacao";
import { brl, num, pct, dataCurta, dataHora } from "@/lib/formato";
import { hojeSP, somaDias } from "@/lib/periodo";
import Esqueleto from "@/components/Esqueleto";

type Resumo = {
  id: string; nome: string; inicio: string; fim: string; meta_ativa: number;
  meta_alunos: number; meta_faturamento: number; alunos: number; faturamento: number; cancelados: number;
  alunos_hoje: number; faturamento_hoje: number; ticket_medio: number | null; ticket_alvo: number | null;
  desconto_medio: number | null; meta_alunos_hoje: number; fase_atual: string | null; preco_atual: number | null;
  fase_fim: string | null; dias_restantes: number; situacao: string; market_share: number | null;
  referencia_ano_anterior: { alunos: number; ticket: number; market_share: number } | null;
  ativa: boolean;
  projecao_alunos: number | null;
};

type Resumo7 = {
  alunos: number; faturamento: number; ticket_medio: number | null;
  leads: number; cancelados: number; dias: number;
  melhor_dia: string | null; melhor_dia_alunos: number | null;
};
type MetaLead = {
  indicador: string; rotulo: string; meta: number; realizado: number;
  atingido: number | null; esperado_hoje: number; situacao: string; identificadores: string[] | null;
  por_crm: number; por_formulario: number; tem_regra: boolean; desde: string | null;
};

type Janela = { id: string; nome: string; dias?: number; semana?: boolean };
const JANELAS: Janela[] = [
  { id: "hoje", nome: "Hoje", dias: 1 },
  { id: "semana", nome: "Esta semana", semana: true },
  { id: "7", nome: "7 dias", dias: 7 },
  { id: "14", nome: "14 dias", dias: 14 },
  { id: "30", nome: "30 dias", dias: 30 },
  { id: "60", nome: "60 dias", dias: 60 },
];
function intervalo(j: Janela) {
  const ate = hojeSP();
  if (j.semana) {
    // semana começa na segunda-feira
    const d = new Date(ate + "T12:00:00Z");
    const desvio = (d.getUTCDay() + 6) % 7;
    return { de: somaDias(ate, -desvio), ate };
  }
  return { de: somaDias(ate, -(j.dias! - 1)), ate };
}

type Faixa = "andamento" | "futuras" | "encerradas" | "todas";
const FAIXAS: { id: Faixa; nome: string }[] = [
  { id: "andamento", nome: "Em andamento" },
  { id: "futuras", nome: "Futuras" },
  { id: "encerradas", nome: "Encerradas" },
  { id: "todas", nome: "Todas" },
];
const naFaixa = (c: Resumo, f: Faixa) =>
  f === "todas" ? true
  : f === "futuras" ? c.situacao === "nao_iniciada"
  : f === "encerradas" ? c.situacao === "encerrada"
  : c.situacao !== "nao_iniciada" && c.situacao !== "encerrada";

// De onde sai cada indicador de captação. As páginas entram na lista porque é
// por elas que se confere o número sem precisar abrir o RD.
function fontesDoIndicador(m: MetaLead) {
  const f = [
    "Conversões de formulário: RD Station Marketing",
    "Pessoas no CRM: RD Station CRM",
    "Quais páginas entram neste indicador: as regras apontadas em Marketing, A classificar",
  ];
  if (m.identificadores?.length) f.push("Páginas contadas: " + m.identificadores.join(" · "));
  return f;
}

const SITUACAO: Record<string, string> = {
  no_ritmo: "No ritmo", atencao: "Atenção", atras: "Atrás", nao_iniciada: "Não iniciada", encerrada: "Encerrada",
};

type Projecao = { projecao_alunos: number | null; meta_alunos: number; ref_ano: number };
type Ritmo = {
  campanha_id: string; nome: string; alunos: number; esperado_hoje: number; hoje: number; ontem: number;
  media_7: number; media_28: number; media_campanha: number | null;
  necessario_dia: number | null; falta: number; dias_restantes: number;
  dias_uteis_restantes: number; anteriores: number;
  cobertura: number | null; projecao_restante: number;
};

export default function Visao() {
  const ultima = useUltima();
  const { volta, em, minutos } = useAtualizacao();
  const indicadores = useIndicadores();
  const [detalhe, setDetalhe] = useState<{ titulo: string; recorte: Recorte } | null>(null);
  const [dados, setDados] = useState<Resumo[] | null>(null);
  const [sync, setSync] = useState<string | null>(null);
  const [proj, setProj] = useState<Record<string, Projecao>>({});
  const [ritmo, setRitmo] = useState<Ritmo[] | null>(null);
  const [faixa, setFaixa] = useState<Faixa>("andamento");
  const [janela, setJanela] = useState<Janela>(JANELAS[0]);
  const [periodo, setPeriodo] = useState<Resumo7 | null>(null);
  const [metasLeads, setMetasLeads] = useState<Record<string, MetaLead[]>>({});
  const [metasProntas, setMetasProntas] = useState(false);

  useEffect(() => {
    buscarCampanhas<Resumo>().then((lista) => {
      setDados(lista);
      // Uma consulta para todas as campanhas, em vez de duas por campanha
      // dentro do laço. Era a consulta mais cara do painel: 1.429 chamadas de
      // 1,8 s só para montar as metas de captação desta tela.
      supabase.rpc("painel_projecao_todas", {}).then(({ data: pr }) => {
        const linhas = (pr as (Projecao & { campanha_id: string })[]) ?? [];
        const mapa: Record<string, Projecao> = {};
        for (const l of linhas) mapa[l.campanha_id] = l;
        setProj(mapa);
      });
      supabase.rpc("painel_metas_leads_todas", {}).then(({ data: ml }) => {
        const linhas = (ml as (MetaLead & { campanha_id: string })[]) ?? [];
        const mapa: Record<string, MetaLead[]> = {};
        for (const l of linhas) (mapa[l.campanha_id] ??= []).push(l);
        setMetasLeads(mapa);
        setMetasProntas(true);
      });
    });
    supabase.rpc("painel_ritmo").then(({ data }) => setRitmo((data as Ritmo[]) ?? []));
    buscarUltimaSync().then(setSync);
  }, [volta]);

  useEffect(() => {
    const { de, ate } = intervalo(janela);
    setPeriodo(null);
    ultima("periodo", supabase.rpc("painel_resumo_periodo", { p_de: de, p_ate: ate }),
      ({ data }) => setPeriodo(((data as Resumo7[]) ?? [])[0] ?? null));
  }, [janela, volta]);

  // O recorte de campanha do topo vale para o ritmo tambem, senao o mesmo
  // filtro deixava uma campanha encerrada fora dos cartoes e dentro da tabela.
  const ritmoFiltrado = (ritmo ?? []).filter((r) =>
    (dados ?? []).some((c) => c.id === r.campanha_id && naFaixa(c, faixa)));

  // A moldura da tela aparece na hora: rótulo, título e a forma da faixa de
  // números. Só o conteúdo é que é esqueleto. Devolver um bloco só no lugar da
  // página inteira fazia a tela piscar de vazio para cheia.
  if (!dados) return (
    <>
      <div className="rotulo">Visão geral</div>
      <h1>Como estamos</h1>
      <Esqueleto tipo="faixa" />
      <Esqueleto tipo="cartoes" />
    </>
  );

  return (
    <>
      <div className="rotulo">Visão geral</div>
      <h1>Como estamos</h1>

      {/* Os dois filtros desta tela moram aqui, acima de tudo, porque os dois
          valem para a tela inteira: a janela manda na faixa de números e o
          recorte de campanha manda nos cartões, nas metas de captação e no
          ritmo. Enquanto o recorte morava na linha do título de Campanhas,
          parecia filtrar só aquele bloco. */}
      <div className="filtros" style={{ marginBottom: 8, flexWrap: "wrap" }}>
        <div className="atalhos">
          {JANELAS.map((j) => (
            <button key={j.id} className={janela.id === j.id ? "ativo" : ""} onClick={() => setJanela(j)}>{j.nome}</button>
          ))}
        </div>
        <div className="atalhos">
          {FAIXAS.map((f) => {
            const quantas = dados.filter((c) => naFaixa(c, f.id)).length;
            return (
              <button key={f.id} className={faixa === f.id ? "ativo" : ""} onClick={() => setFaixa(f.id)} disabled={quantas === 0}>
                {f.nome} ({quantas})
              </button>
            );
          })}
        </div>
        <span className="mudo num" style={{ marginLeft: "auto" }}>
          {(() => { const { de, ate } = intervalo(janela); return de === ate ? dataCurta(ate) : `${dataCurta(de)} a ${dataCurta(ate)}`; })()}
          {" · sincronizado "}{dataHora(sync)}
          {" · tela de "}{horaCurta(em)}
        </span>
      </div>

      <div className="faixa">
        <div
          className={periodo && periodo.alunos > 0 ? "abre" : undefined}
          onClick={() => {
            if (!periodo || !periodo.alunos) return;
            const { de, ate } = intervalo(janela);
            setDetalhe({ titulo: "Matrículas de " + (de === ate ? dataCurta(ate) : `${dataCurta(de)} a ${dataCurta(ate)}`),
                         recorte: { p_de: de, p_ate: ate } });
          }}
        >
          <div className="rotulo">Matrículas</div>
          <div className="valor num">{periodo ? num(periodo.alunos) : "..."}</div>
          {periodo && periodo.dias > 1 && <div className="mudo num">{num((periodo.alunos / periodo.dias).toFixed(1))} por dia</div>}
        </div>
        <div>
          <div className="rotulo">Faturamento</div>
          <div className="valor num">{periodo ? brl(periodo.faturamento) : "..."}</div>
          <div className="mudo num">{periodo?.ticket_medio ? "ticket " + brl(periodo.ticket_medio) : ""}</div>
        </div>
        <div>
          <div className="rotulo">Leads</div>
          <div className="valor num">{periodo ? num(periodo.leads) : "..."}</div>
          {periodo && periodo.alunos > 0 && periodo.leads > 0 && (
            <div className="mudo num">{num(Math.round(periodo.leads / periodo.alunos))} leads por matrícula</div>
          )}
        </div>
        <div>
          <div className="rotulo">Melhor dia</div>
          <div className="valor num">{periodo?.melhor_dia ? num(periodo.melhor_dia_alunos) : "-"}</div>
          <div className="mudo num">{periodo?.melhor_dia ? dataCurta(periodo.melhor_dia) : ""}</div>
        </div>
        <div>
          <div className="rotulo">Cancelamentos</div>
          <div className="valor num">{periodo ? num(periodo.cancelados) : "..."}</div>
          <div className="mudo">fora da conta</div>
        </div>
      </div>
      <p className="nota">
        Os cinco números da janela escolhida acima, para bater o olho antes de descer para campanha
        nenhuma. Matrícula é venda fechada, não proposta. Faturamento é o valor cheio da matrícula no
        dia em que ela foi lançada, não a parcela que entrou no caixa.
        <Ajuda titulo="De onde sai cada número"
          fontes={["Matrículas, faturamento e ticket: planilha comercial, pela data da compra",
                   "Leads: pessoas criadas no RD Station CRM no período",
                   "Cancelamentos: a própria planilha, pelas matrículas com condição cancelada"]}>
          <b>Matrículas</b> conta linha de venda, não pessoa: quem compra dois cursos aparece duas vezes.
          <b> Ticket</b> é faturamento dividido por matrícula no período, então ele sobe e desce com o mix
          de produto e não só com desconto. <b>Leads por matrícula</b> é quanto a captação precisou
          entregar para sair uma venda, e serve para comparar período com período, não como meta.
          <b> Cancelamentos</b> ficam de fora das outras quatro contas de propósito: estão aqui só para
          você saber o tamanho da perda. Clicando em Matrículas abre a lista nome por nome.
        </Ajuda>
      </p>

      <h2><span className="idx" /> Campanhas</h2>
      <p className="nota">
        Um cartão por campanha cadastrada, para responder em um olhar se ela está no lugar certo do
        calendário dela. Barra preta é o realizado, traço vermelho é onde a meta ativa espera que a
        campanha esteja hoje.
        <Ajuda titulo="O que cada cartão mostra"
          fontes={["Campanhas, metas e fases: cadastro em Ajustes, Campanhas e metas",
                   "Matrículas e faturamento: planilha comercial, pela turma de cada venda",
                   "Fecha em: curva do mesmo curso no ano anterior, no mesmo dia de vida da campanha"]}>
          <b>Meta ativa</b> é a meta que está valendo agora, de 0 a 3, e não a mais alta: a barra mede
          contra ela. <b>Esperado hoje</b> sai da escada de fases, então campanha que concentra venda no
          fim aparece adiantada no começo. <b>Fecha em</b> é projeção, não promessa: pesa a curva do mesmo
          curso no ano anterior. O selo diz a situação (No ritmo, Atenção, Atrás) comparando realizado com
          esperado hoje. O detalhe do ritmo, com quanto falta e quantos dias úteis sobram, está em
          <b> Ritmo diário de matrículas</b>, no fim desta tela.
        </Ajuda>
      </p>
      <div className="cards">
        {dados.filter((c) => naFaixa(c, faixa)).map((c) => {
          const ating = c.meta_alunos ? c.alunos / c.meta_alunos : 0;
          const esperado = c.meta_alunos ? c.meta_alunos_hoje / c.meta_alunos : 0;
          return (
            <article className="card" key={c.id}>
              <div className="card-top">
                <div>
                  <div className="rotulo">{dataCurta(c.inicio)} a {dataCurta(c.fim)} · Meta {c.meta_ativa}</div>
                  <h3>{c.nome}</h3>
                </div>
                <span className={"selo " + c.situacao}>{SITUACAO[c.situacao] ?? c.situacao}</span>
              </div>

              <div
                className="grande num abre"
                title="Ver as matrículas desta campanha"
                onClick={() => setDetalhe({ titulo: c.nome, recorte: { p_campanha: c.id } })}
              >{num(c.alunos)} <small>/ {num(c.meta_alunos)} alunos</small></div>
              <div className="barra" aria-label="Progresso da meta">
                <i style={{ width: `${Math.min(ating, 1) * 100}%` }} />
                <b style={{ left: `${Math.min(esperado, 1) * 100}%` }} title="Meta esperada para hoje" />
              </div>
              <div className="legenda num"><span>{pct(ating)} da meta</span><span>esperado hoje: {num(c.meta_alunos_hoje)}</span></div>

              <div className="grade">
                <div><div className="rotulo">Faturamento</div><div className="v num">{brl(c.faturamento)}</div><div className="mudo num">de {brl(c.meta_faturamento)}</div></div>
                <div><div className="rotulo">Ticket médio</div><div className="v num">{brl(c.ticket_medio)}</div><div className="mudo num">alvo {brl(c.ticket_alvo)}</div></div>
                <div><div className="rotulo">Fase atual</div><div className="v">{c.fase_atual ?? "-"}</div><div className="mudo num">{c.preco_atual ? brl(c.preco_atual, 2) + " até " + dataCurta(c.fase_fim) : ""}</div></div>
                <div><div className="rotulo">Dias restantes</div><div className="v num">{num(c.dias_restantes)}</div><div className="mudo">até o fim da campanha</div></div>
                <div>
                  <div className="rotulo">Fatia do mercado</div>
                  <div className="v num">{pct(c.market_share, 2)}</div>
                  <div className="mudo num">
                    {c.referencia_ano_anterior?.market_share
                      ? "no ano passado foi " + pct(c.referencia_ano_anterior.market_share, 2)
                      : "dos candidatos do vestibular"}
                  </div>
                </div>
                {/* Uma celula so: o numero de acao por dia e onde a campanha
                    fecha. O detalhe (faltam, dias uteis, media de 7 dias) mora
                    na tabela Ritmo diario, para nao dar o mesmo numero duas vezes. */}
                <div>
                  <div className="rotulo">Ritmo necessário</div>
                  {(() => {
                    const r = ritmo?.find((x) => x.campanha_id === c.id);
                    if (!r) return <div className="v num">-</div>;
                    const prec = r.necessario_dia == null ? null : Number(r.necessario_dia);
                    if (prec == null || Number(r.falta) <= 0)
                      return <><div className="v">meta batida</div><div className="mudo">nada a fazer</div></>;
                    const p = proj[c.id]?.projecao_alunos;
                    return (
                      <>
                        <div className="v num">{num(prec.toFixed(1))} <small>por dia útil</small></div>
                        {p != null ? (
                          <div className={"mudo num " + (Number(p) >= c.meta_alunos ? "ok" : "alerta")}>
                            fecha em {num(p)} de {num(c.meta_alunos)}
                          </div>
                        ) : (
                          <div className={"mudo num " + (Number(r.media_7) >= prec ? "ok" : "alerta")}>
                            ritmo de hoje {num(Number(r.media_7).toFixed(1))}
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {dados.filter((c) => naFaixa(c, faixa)).length === 0 && (
        <p className="mudo">Nenhuma campanha nesta situação.</p>
      )}
      {/* Turma que ainda não virou campanha não aparece acima e some da tela.
          Foi o que aconteceu com 2027 quando começou a vender. */}
      <Acompanhando volta={volta} />

      <h2><span className="idx" /> Metas de captação</h2>
      <p className="nota">
        A conta de marketing de cada campanha: quanto lead a captação prometeu entregar e quanto já
        entregou. Serve para saber se uma campanha atrasada está atrasada na venda ou antes dela, na
        entrada de gente.
        <Ajuda titulo="Como ler as metas de captação"
          fontes={["Metas de captação: cadastro em Ajustes, Campanhas e metas",
                   "Pessoas no CRM: RD Station CRM",
                   "Conversões de formulário: RD Station Marketing",
                   "Quais páginas contam em cada indicador: as regras apontadas em Marketing, A classificar"]}>
          Cada barra é um indicador de captação da campanha, medido contra a meta cadastrada, com o traço
          marcando o esperado para hoje. Indicador sem meta, como material rico, aparece só com o número
          porque é acompanhamento e não cobrança. O Ⓘ ao lado de cada indicador diz exatamente quais
          páginas e formulários entram naquela conta.
        </Ajuda>
      </p>
      {!metasProntas ? (
        <Esqueleto tipo="cartoes" />
      ) : dados.filter((c) => naFaixa(c, faixa) && metasLeads[c.id]?.length).length === 0 ? (
        <p className="mudo">
          {Object.keys(metasLeads).length === 0
            ? "Nenhuma meta de captação cadastrada."
            : "Nenhuma campanha com meta de captação no recorte escolhido acima."}
        </p>
      ) : (
        <>
          <div className="cards">
            {dados.filter((c) => naFaixa(c, faixa) && metasLeads[c.id]?.length).map((c) => (
              <article className="card" key={c.id}>
                <div className="card-top">
                  <div>
                    <div className="rotulo">Marketing</div>
                    <h3>{c.nome}</h3>
                  </div>
                </div>
                {metasLeads[c.id].map((m) => {
                  const ating = m.atingido == null ? 0 : Number(m.atingido);
                  const esperado = m.meta > 0 ? Number(m.esperado_hoje) / m.meta : 0;
                  const ind = indicadores.find((i) => i.id === m.indicador);
                  const semMeta = !m.meta;
                  return (
                    <div key={m.indicador} style={{ marginTop: 16 }}>
                      <div className="legenda">
                        <span>
                          <b>{m.rotulo}</b>
                          {/* Toda a procedência do indicador mora aqui dentro: as duas
                              contagens, desde quando conta e quais páginas entram. Antes
                              eram três linhas de letra miúda debaixo de cada barra. */}
                          <Ajuda titulo={m.rotulo} fontes={fontesDoIndicador(m)}>
                            {m.tem_regra && Number(m.por_crm) > 0 && Number(m.por_formulario) > 0 ? (
                              <>
                                São duas contagens para a mesma coisa: {num(m.por_crm)} pessoas pelo CRM
                                e {num(m.por_formulario)} conversões no formulário. Vale o do CRM, que conta
                                gente, enquanto o formulário conta cada envio, e a mesma pessoa pode baixar
                                dois materiais.{" "}
                              </>
                            ) : null}
                            {m.desde ? <>A conta começa em {dataCurta(m.desde)}, que é quando a captação desta campanha abriu.</> : null}
                          </Ajuda>
                        </span>
                        {!semMeta && (
                          <span className={"selo " + m.situacao} style={{ fontSize: 10 }}>{SITUACAO[m.situacao] ?? m.situacao}</span>
                        )}
                      </div>
                      {/* Indicador sem meta, como material rico, é acompanhamento
                          e não cobrança: mostra o número e não desenha barra. */}
                      {semMeta ? (
                        <div className="legenda num" style={{ marginTop: 2 }}>
                          <span><b>{num(m.realizado)}</b> no período</span>
                          {ind && !ind.conta_como_lead && (
                            <span className="mudo">fora da conta de leads captados</span>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="barra">
                            <i style={{ width: `${Math.min(ating, 1) * 100}%` }} />
                            <b style={{ left: `${Math.min(esperado, 1) * 100}%` }} title="Esperado para hoje" />
                          </div>
                          <div className="legenda num">
                            <span>{num(m.realizado)} de {num(m.meta)} · {pct(ating)}</span>
                            <span>esperado hoje: {num(m.esperado_hoje)}</span>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </article>
            ))}
          </div>
          <p className="rodape">
        O Ⓘ ao lado de cada indicador diz o que ele conta e quais páginas entram.
        <Ajuda titulo="O que entra em cada indicador"
          fontes={["Conversões de formulário: RD Station Marketing",
                   "Pessoas no CRM: RD Station CRM",
                   "Quais formulários contam em cada indicador: as regras apontadas em Marketing, A classificar",
                   "Material rico não conta como lead: definido no cadastro do indicador"]}>
          Material rico aparece separado e fora da conta de leads captados: quem baixa material vai para o
          Agente de Pré-vendas, não para a fila do comercial, e somar os dois inflaria a captação e pioraria a
          conversão do time sem ninguém ter feito nada errado. Leads captados e inscritos nas lives contam
          unidades diferentes de propósito: o CRM conta pessoa, o formulário conta envio, e quem preenche duas
          vezes aparece duas vezes no segundo. Quando os dois existem, vale o do CRM. A contagem começa no
          primeiro dia em que o formulário da campanha registrou inscrição, que costuma ser antes de a campanha
          abrir.
        </Ajuda>
      </p>
        </>
      )}

      <h2><span className="idx" /> Ritmo diário de matrículas</h2>
      <p className="nota">
        A tabela de decisão da semana: quanto falta para a meta, quantos dias úteis sobram e quanto
        precisa sair por dia para chegar. É aqui que se decide se o problema é esforço ou se é prazo.
        <Ajuda titulo="O que cada coluna responde"
          fontes={["Realizado, hoje e ontem: planilha comercial, pela turma de cada venda",
                   "Esperado hoje e faltam: escada de fases da campanha, em Ajustes",
                   "Média e precisa por dia: só dias úteis, sábado e domingo fora"]}>
          <b>Realizado</b> é o total da campanha até agora. <b>Esperado hoje</b> é onde a escada de fases
          dizia que ela estaria. <b>Média 7 dias úteis</b> é o ritmo que o time está entregando de fato, e
          <b> precisa por dia útil</b> é o ritmo que a meta exige daqui até o fim: comparar os dois é a
          leitura mais honesta da tela. Média e ritmo contam só dia útil porque fim de semana é pouco mais
          de três por cento das matrículas e, contado como dia normal, puxava a média para baixo e fazia o
          necessário parecer menor do que é.
        </Ajuda>
      </p>
      {!ritmo ? <Esqueleto /> : ritmoFiltrado.length === 0 ? (
        <p className="mudo">
          {ritmo.length === 0
            ? "Nenhuma campanha ativa."
            : "Nenhuma campanha com ritmo no recorte escolhido acima."}
        </p>
      ) : (
        <>
          <div className="rolar">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Campanha</th>
                  <th className="n">Realizado</th>
                  <th className="n">Esperado hoje</th>
                  <th className="n">Hoje · ontem · antes</th>
                  <th className="n">Média 7 dias úteis</th>
                  <th className="n">Precisa por dia útil</th>
                  <th className="n">Faltam</th>
                  <th>No ritmo das últimas semanas</th>
                </tr>
              </thead>
              <tbody>
                {ritmoFiltrado.map((r) => {
                  const cob = r.cobertura == null ? null : Number(r.cobertura);
                  const entrega = Number(r.projecao_restante);
                  const cobre = entrega >= r.falta;
                  return (
                    <tr key={r.campanha_id}>
                      <td><b>{r.nome}</b></td>
                      <td className="n"><b>{num(r.alunos)}</b></td>
                      <td className="n">
                        {num(r.esperado_hoje)}
                        <div className="rotulo">{Number(r.alunos) - Number(r.esperado_hoje) >= 0 ? "+" : ""}{num(Number(r.alunos) - Number(r.esperado_hoje))}</div>
                      </td>
                      {/* Três contagens de dias recentes ocupavam três colunas e
                          empurravam o resto da tabela para fora da tela. Juntas
                          numa célula só continuam legíveis e devolvem a largura. */}
                      <td className="n">
                        <b>{num(r.hoje)}</b>
                        <span className="mudo"> · {num(r.ontem)} · {Number(r.anteriores ?? 0) > 0 ? num(r.anteriores) : "-"}</span>
                      </td>
                      <td className="n"><b>{num(r.media_7)}</b><div className="rotulo">28d: {num(r.media_28)}</div></td>
                      <td className="n">
                        {r.necessario_dia == null ? "-" : num(r.necessario_dia)}
                        <div className="mini"><i style={{ width: `${Math.min(cob ?? 0, 1.5) / 1.5 * 100}%` }} /></div>
                        <div className="rotulo num">{cob == null ? "-" : num(cob) + "x o necessário"}</div>
                      </td>
                      {/* Faltam e dias úteis eram duas colunas, e a última coluna
                          da tabela ficava cortada mesmo no notebook. A pergunta é
                          uma só: quanto falta e em quanto tempo. */}
                      <td className="n">
                        <b>{num(r.falta)}</b>
                        <div className="rotulo">em {num(r.dias_uteis_restantes ?? r.dias_restantes)} dias úteis</div>
                        <div className="rotulo">{num(r.dias_restantes)} corridos</div>
                      </td>
                      <td>
                        <span className={"selo " + (cobre ? "no_ritmo" : "atras")}>
                          {cobre ? "entrega a meta" : "falta " + num(r.falta - entrega)}
                        </span>
                        <div className="rotulo num">entregaria {num(entrega)} alunos</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="n">{num(ritmoFiltrado.reduce((s, r) => s + Number(r.alunos), 0))}</td>
                  <td className="n">{num(ritmoFiltrado.reduce((s, r) => s + Number(r.esperado_hoje), 0))}</td>
                  <td className="n">
                    <b>{num(ritmoFiltrado.reduce((s, r) => s + Number(r.hoje), 0))}</b>
                    <span className="mudo"> · {num(ritmoFiltrado.reduce((s, r) => s + Number(r.ontem), 0))} · {num(ritmoFiltrado.reduce((s, r) => s + Number(r.anteriores ?? 0), 0))}</span>
                  </td>
                  <td className="n">{num(ritmoFiltrado.reduce((s, r) => s + Number(r.media_7), 0).toFixed(2))}</td>
                  <td className="n">{num(ritmoFiltrado.reduce((s, r) => s + Number(r.necessario_dia ?? 0), 0).toFixed(2))}</td>
                  <td className="n">{num(ritmoFiltrado.reduce((s, r) => s + Number(r.falta), 0))}</td>
                  <td className="n">{num(ritmoFiltrado.reduce((s, r) => s + Number(r.projecao_restante), 0))} alunos</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="rodape">
            São três leituras diferentes e elas podem discordar entre si.
            <Ajuda titulo="Por que as três leituras discordam"
              fontes={["Esperado hoje: escada de fases da campanha",
                       "Ritmo das últimas semanas: média de 7 dias úteis",
                       "Projeção: curva do mesmo curso no ano anterior"]}>
              <b>Esperado hoje</b> vem da escada de fases, então uma campanha que concentra venda no fim
              aparece adiantada no começo.<b> No ritmo das últimas semanas</b> repete a média de 7 dias até
              o fim, sem considerar sazonalidade. O <b>fecha em</b> do card da campanha pesa a curva do ano
              anterior e costuma ser a leitura mais próxima do resultado final.
            </Ajuda>
          </p>
        </>
      )}
      {detalhe && (
        <Detalhe titulo={detalhe.titulo} recorte={detalhe.recorte} aoFechar={() => setDetalhe(null)} />
      )}
    </>
  );
}