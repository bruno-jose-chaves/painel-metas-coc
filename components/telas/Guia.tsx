"use client";
import { useState } from "react";
import { AREAS, vePapel, type Papel as PapelSistema } from "@/lib/telas";

// A tela de "por onde começo".
//
// O painel tem cinco áreas e vinte telas, e quem chega não sabe se o que
// procura está em Campanha ou em Comercial. Em vez de um manual, que ninguém
// lê, duas perguntas: o que você faz, e o que quer saber agora. O resultado é
// uma lista curta de telas, na ordem em que vale abrir.

type Papel = "comercial" | "marketing" | "diretoria" | "pedagogico";
type Pergunta =
  | "como_vamos" | "o_que_fazer_hoje" | "de_onde_vem" | "quem_vende"
  | "comparar" | "conferir_dado";

const PAPEIS: { id: Papel; nome: string; oque: string }[] = [
  { id: "comercial", nome: "Comercial", oque: "Falo com lead e fecho matrícula" },
  { id: "marketing", nome: "Marketing", oque: "Trago lead e cuido de campanha" },
  { id: "diretoria", nome: "Diretoria", oque: "Acompanho meta e decido rumo" },
  { id: "pedagogico", nome: "Leitor", oque: "Só acompanho os números, sem cadastrar nada" },
];

const PERGUNTAS: { id: Pergunta; nome: string }[] = [
  { id: "como_vamos", nome: "Como estamos indo contra a meta" },
  { id: "o_que_fazer_hoje", nome: "O que eu preciso fazer hoje" },
  { id: "de_onde_vem", nome: "De onde está vindo o lead" },
  { id: "quem_vende", nome: "Quem está vendendo, e quanto" },
  { id: "comparar", nome: "Comparar com o ano passado" },
  { id: "conferir_dado", nome: "Conferir se um número está certo" },
];

type Sugestao = { tela: string; link: string; porque: string };

// A regra é a mesma para todo mundo: a pergunta manda, o papel ajusta a ordem e
// acrescenta o que é do dia a dia daquela pessoa.
const POR_PERGUNTA: Record<Pergunta, Sugestao[]> = {
  como_vamos: [
    { tela: "Hoje · Resumo", link: "/", porque: "O cartão de cada campanha no ar, com meta, ritmo e projeção" },
    { tela: "Campanha · Campanha em curso", link: "/campanha/", porque: "A mesma campanha por dentro: projeção de fechamento, ritmo por dia útil e escada de fases" },
  ],
  o_que_fazer_hoje: [
    { tela: "A estrela, no canto superior direito", link: "/", porque: "O que está aberto agora e some sozinho quando alguém resolve" },
    { tela: "Hoje · Operação do dia", link: "/?v=operacao", porque: "Lead novo, lead requentado e conversa do dia, pessoa por pessoa" },
    { tela: "Comercial · O que está escapando", link: "/comercial/?v=atendimento", porque: "A fila do que some sem ninguém ver, com nome, dono e o que fazer" },
  ],
  de_onde_vem: [
    { tela: "Marketing · Captação", link: "/marketing/", porque: "Quantos leads entraram por dia e por página, contra a meta" },
    { tela: "Marketing · Passagem para o CRM", link: "/marketing/?v=passagem", porque: "Se o lead que o formulário captou virou mesmo negociação" },
    { tela: "Marketing · Anúncios", link: "/marketing/?v=anuncios", porque: "Quem chegou por peça de clique para WhatsApp" },
    { tela: "Campanha · Da origem à matrícula", link: "/campanha/", porque: "Qual origem virou aluno de verdade, não só lead" },
  ],
  quem_vende: [
    { tela: "Comercial · Time", link: "/comercial/", porque: "Quanto cada um recebeu de lead, fechou e deixou pendurado" },
    { tela: "Comercial · Lançamentos", link: "/comercial/?v=lancamentos", porque: "A matrícula como foi lançada: aluno, curso, valor e desconto" },
    { tela: "Comercial · Agente de Pré-vendas", link: "/comercial/?v=agente", porque: "Quanto do que o agente abriu respondeu, aqueceu e chegou no comercial" },
    { tela: "Comercial · Qualidade do lead", link: "/comercial/?v=qualidade", porque: "Quem respondeu, quanto esperou pelo atendimento e quanto virou matrícula, por canal" },
  ],
  comparar: [
    { tela: "Campanha · Turma contra turma", link: "/campanha/?v=comparar", porque: "Duas turmas sobrepostas pelo dia da turma, no mesmo ponto de venda" },
    { tela: "Campanha · Histórico entre anos", link: "/campanha/?v=historico", porque: "O mesmo curso em anos diferentes, com curva sobreposta" },
    { tela: "Campanha · Upsell entre cursos", link: "/campanha/?v=upsell", porque: "Quem comprou um curso e comprou outro, com o ano anterior ao lado" },
    { tela: "Comercial · Vendas dia a dia", link: "/comercial/", porque: "Escolha a comparação com o período anterior, o ano passado ou a mesma turma" },
  ],
  conferir_dado: [
    { tela: "O Ⓘ ao lado de cada bloco", link: "/", porque: "Diz de onde o número vem e quais bases foram cruzadas" },
    { tela: "Clicar no número", link: "/comercial/", porque: "Onde o painel conta matrícula, clicar abre a lista nome por nome" },
    { tela: "Comercial · Lançamentos, modo O que vale conferir", link: "/comercial/?v=lancamentos", porque: "Casos que o painel marcou como estranhos e pedem olho humano" },
    { tela: "Ajustes · Acesso e integrações", link: "/ajustes/?v=sistema", porque: "Última sincronização de cada fonte e saúde dos dados" },
  ],
};

const DO_DIA: Record<Papel, Sugestao[]> = {
  comercial: [
    { tela: "Hoje · Meu painel", link: "/?v=meu", porque: "Suas matrículas, sua comissão, você contra a média do time e a fila que está na sua mão" },
    { tela: "A estrela, no canto superior direito", link: "/", porque: "Mostra só o que é seu: conversa sem resposta, lead que voltou a falar, virada de preço" },
    { tela: "Comercial · O que está escapando", link: "/comercial/?v=atendimento", porque: "Pagamento pendente, conversa sem card e negociação dormindo, na sua mão" },
  ],
  marketing: [
    { tela: "Marketing · A classificar", link: "/marketing/?v=classificar", porque: "Página, campanha do CRM ou etiqueta captando sem curso apontado não entra na conta de campanha nenhuma" },
  ],
  diretoria: [
    { tela: "Ajustes · Campanhas e metas", link: "/ajustes/", porque: "Cadastro de campanha, fases, metas e turmas por ano" },
  ],
  pedagogico: [],
};

// O papel do sistema já diz o que a pessoa faz: a tela abre com ele marcado,
// e a pessoa ainda pode trocar para ver o caminho de outro papel.
const DO_SISTEMA: Record<PapelSistema, Papel> = {
  admin: "diretoria", comercial: "comercial", marketing: "marketing", leitor: "pedagogico",
};

// Sugestão que leva a uma tela que o acesso da pessoa não abre não é sugestão:
// o vendedor clicava em "Vendas dia a dia" e caía numa aba que não existe para ele.
function abre(link: string, quem: PapelSistema) {
  const url = new URL(link, "http://x");
  const area = AREAS.find((a) => a.href === url.pathname);
  if (!area) return true;
  const v = url.searchParams.get("v");
  const tela = v ? area.telas.find((t) => t.id === v) : area.telas[0];
  return vePapel(area, quem) && (!tela || vePapel(tela, quem));
}

export default function Guia({ papelSistema }: { papelSistema?: PapelSistema }) {
  const [papel, setPapel] = useState<Papel | null>(papelSistema ? DO_SISTEMA[papelSistema] : null);
  const [pergunta, setPergunta] = useState<Pergunta | null>(null);

  const sugestoes = pergunta
    ? [...POR_PERGUNTA[pergunta], ...(papel ? DO_DIA[papel] : [])]
        .filter((s, i, lista) => lista.findIndex((x) => x.tela === s.tela) === i)
        .filter((s) => !papelSistema || abre(s.link, papelSistema))
    : [];

  return (
    <>
      <div className="rotulo">Por onde começar</div>
      <h1>O que você quer saber?</h1>
      <p className="nota">
        Duas perguntas e o painel diz quais telas abrir, na ordem. Nada aqui muda dado nenhum.
        Se você já sabe o que procura, o <b>Procurar</b> lá em cima abre a tela direto pelo nome,
        pela palavra que você usaria falando ou pelo código de três dígitos.
      </p>

      <h2><span className="idx" /> O que você faz</h2>
      <p className="nota">
        Escolha o seu papel. Ele só muda a ordem em que as telas são sugeridas aqui embaixo, porque a
        mesma pergunta se responde em telas diferentes dependendo de quem pergunta.
      </p>
      <div className="cards" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        {PAPEIS.map((p) => (
          <button
            key={p.id}
            className={"escolha" + (papel === p.id ? " ativa" : "")}
            onClick={() => setPapel(p.id)}
          >
            <b>{p.nome}</b>
            <span>{p.oque}</span>
          </button>
        ))}
      </div>

      <h2><span className="idx" /> O que você quer saber agora</h2>
      <p className="nota">
        A pergunta que você tem na mão agora. É ela que escolhe as telas: o painel tem mais de setenta
        blocos, e quase nenhuma pergunta precisa de mais de três.
      </p>
      <div className="cards" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))" }}>
        {PERGUNTAS.map((p) => (
          <button
            key={p.id}
            className={"escolha" + (pergunta === p.id ? " ativa" : "")}
            onClick={() => setPergunta(p.id)}
          >
            <b>{p.nome}</b>
          </button>
        ))}
      </div>

      <h2><span className="idx" /> Onde olhar</h2>
      <p className="nota">
        As telas que respondem a sua pergunta, na ordem de abrir, com o motivo de cada uma. Clique no
        nome para ir direto.
      </p>
      {!pergunta ? (
        <p className="mudo">Escolha o que você quer saber e a lista aparece aqui.</p>
      ) : sugestoes.length === 0 ? (
        <p className="mudo">As telas que respondem isso não fazem parte do seu acesso. Se precisar, peça para a diretoria.</p>
      ) : (
        <div className="marcos">
          {sugestoes.map((s, i) => (
            <div key={s.tela}>
              <span className="quando num">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <a href={s.link}><b>{s.tela}</b></a>
                <div className="mudo">{s.porque}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <h2><span className="idx" /> Três coisas que valem para o painel inteiro</h2>
      <p className="nota">
        Três hábitos que servem em qualquer tela. Vale ler uma vez: eles economizam a maior parte das
        perguntas sobre de onde vem um número.
      </p>
      <div className="marcos">
        <div>
          <span className="quando">Ⓘ</span>
          <div>
            <b>O Ⓘ conta de onde o número vem</b>
            <div className="mudo">Passe o mouse e ele mostra a explicação completa e quais bases foram cruzadas.</div>
          </div>
        </div>
        <div>
          <span className="quando">Clique</span>
          <div>
            <b>Número de matrícula abre a lista</b>
            <div className="mudo">No resumo, no cartão de campanha, na fase, no vendedor e no ponto do gráfico.</div>
          </div>
        </div>
        <div>
          <span className="quando">Filtro</span>
          <div>
            <b>O filtro vale para a página inteira</b>
            <div className="mudo">Trocar curso ou período muda todos os blocos daquela tela, não só o de baixo.</div>
          </div>
        </div>
      </div>
    </>
  );
}
