"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useUltima } from "@/lib/consulta";
import { useAtualizacao, horaCurta } from "@/lib/atualizacao";
import { brl, num, pct, dataCurta } from "@/lib/formato";
import Ajuda from "@/components/Ajuda";
import Esqueleto from "@/components/Esqueleto";

// Bônus por meta das Premiações 2026: o quanto o time recebe quando a campanha
// bate a Meta 1, 2 ou 3, e quanto cabe a cada pessoa nos dois bolos.
type Linha = {
  campanha_id: string; campanha: string; situacao: string; inicio: string; fim: string;
  faturamento: number; meta0: number; meta1: number; meta2: number; meta3: number;
  nivel: number; percentual: number; bonus: number; bolo_a: number; bolo_b: number;
  proxima_meta: number | null; falta_proxima: number | null; bonus_proxima: number | null;
  pesos: number; comerciais: number; por_peso_a: number | null; por_comercial_b: number | null;
};
type Pessoa = { nome: string; area: string; contrato: "clt" | "mei"; comercial: boolean; ativo: boolean };

const NIVEL = (n: number) => (n < 0 ? "Abaixo da Meta 0" : `Meta ${n}`);
const SITUACAO: Record<string, string> = {
  no_ritmo: "No ritmo", atencao: "Atenção", atras: "Atrás", nao_iniciada: "Não iniciada", encerrada: "Encerrada",
};

export default function Bonus() {
  const ultima = useUltima();
  const { volta, em, minutos } = useAtualizacao();
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [pessoas, setPessoas] = useState<Pessoa[] | null>(null);
  const [sel, setSel] = useState<string>("");
  const [aviso, setAviso] = useState<string | null>(null);

  const carregarPessoas = () =>
    supabase.from("premiacao_pessoas").select("nome,area,contrato,comercial,ativo").order("area").order("nome")
      .then(({ data }) => setPessoas((data as Pessoa[]) ?? []));

  useEffect(() => {
    ultima("bonus", supabase.rpc("painel_bonus_metas"), ({ data }) => {
      const l = (data as Linha[]) ?? [];
      setLinhas(l);
      setSel((atual) => (atual && l.some((x) => x.campanha_id === atual) ? atual : l[0]?.campanha_id ?? ""));
    });
    carregarPessoas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [volta]);

  async function alternar(p: Pessoa) {
    setAviso(null);
    const { data, error } = await supabase.from("premiacao_pessoas")
      .update({ ativo: !p.ativo, atualizado_em: new Date().toISOString() }).eq("nome", p.nome).select("nome");
    if (error || !data?.length) setAviso("Não foi possível mudar " + p.nome + ". " + (error?.message ?? "Falta permissão."));
    else {
      carregarPessoas();
      ultima("bonus", supabase.rpc("painel_bonus_metas"), ({ data: d }) => setLinhas((d as Linha[]) ?? []));
    }
  }

  const c = (linhas ?? []).find((x) => x.campanha_id === sel);

  return (
    <>
      <div className="rotulo">Comercial</div>
      <h1>Bônus por meta</h1>
      <p className="carimbo num">Dados de {horaCurta(em)}, atualiza sozinho a cada {minutos} minutos.</p>

      <h2><span className="idx" /> Quanto cada campanha já paga</h2>
      <p className="nota">
        O bônus é uma porcentagem do faturamento bruto do curso: Meta 1 paga 0,5%, Meta 2 paga 1% e
        Meta 3 paga 2,5%. Abaixo da Meta 1 não há bônus.
        <Ajuda titulo="Como o bônus é dividido"
          fontes={["Faturamento: planilha de vendas, o mesmo número de Campanha",
                   "Metas: Ajustes, Campanhas e metas",
                   "Regra: Premiações 2026, modelo v3"]}>
          70% vai para o <b>Bolo A</b>, dividido entre todo o time ativo: CLT conta peso 1 e MEI conta
          peso 0,5, e o comercial entra também. 30% vai para o <b>Bolo B</b>, só dos comerciais CLT, em
          partes iguais. Consultor externo recebe só a comissão fixa e não entra em nenhum bolo. Enquanto
          a campanha está aberta, o valor é o de hoje e muda até o fim.
        </Ajuda>
      </p>
      {!linhas ? <Esqueleto /> : linhas.length === 0 ? (
        <p className="mudo">Nenhuma campanha com meta cadastrada.</p>
      ) : (
        <div className="rolar">
          <table className="tabela">
            <thead>
              <tr>
                <th>Campanha</th><th>Situação</th><th className="n">Faturamento</th><th>Meta batida</th>
                <th className="n">Bônus</th><th className="n">Bolo A</th><th className="n">Bolo B</th><th>Próximo degrau</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => (
                <tr key={l.campanha_id} className={l.campanha_id === sel ? "selecionada" : undefined}
                    onClick={() => setSel(l.campanha_id)} style={{ cursor: "pointer" }}>
                  <td>
                    <b>{l.campanha}</b>
                    <div className="mudo num">{dataCurta(l.inicio)} a {dataCurta(l.fim)}</div>
                  </td>
                  <td><span className={"selo " + l.situacao}>{SITUACAO[l.situacao] ?? l.situacao}</span></td>
                  <td className="n">{brl(l.faturamento)}</td>
                  <td>{NIVEL(l.nivel)}{l.percentual > 0 && <span className="mudo"> · {pct(Number(l.percentual), 1)}</span>}</td>
                  <td className="n"><b>{brl(l.bonus)}</b></td>
                  <td className="n">{brl(l.bolo_a)}</td>
                  <td className="n">{brl(l.bolo_b)}</td>
                  <td className="mudo">
                    {l.proxima_meta != null && l.falta_proxima != null
                      ? `Faltam ${brl(l.falta_proxima)} para a Meta ${l.proxima_meta}, que paga ${brl(l.bonus_proxima)}`
                      : "Meta 3 batida"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2><span className="idx" /> Quanto cabe a cada pessoa</h2>
      <p className="nota">
        A divisão da campanha escolhida na tabela acima{c ? `: ${c.campanha}` : ""}. Desmarque quem saiu
        do time para tirar a pessoa da conta; a lista começou com o time de maio de 2026.
      </p>
      {aviso && <div className="aviso erro">{aviso}</div>}
      {/* Sem campanha com meta não há o que dividir: antes o esqueleto de
          carregando ficava girando para sempre. */}
      {linhas && linhas.length === 0 ? (
        <p className="mudo">A divisão aparece quando houver campanha com meta cadastrada.</p>
      ) : !pessoas || !c ? <Esqueleto /> : (
        <div className="rolar">
          <table className="tabela">
            <thead>
              <tr>
                <th>Ativo</th><th>Pessoa</th><th>Área</th><th>Contrato</th>
                <th className="n">Bolo A</th><th className="n">Bolo B</th><th className="n">Total</th>
              </tr>
            </thead>
            <tbody>
              {pessoas.map((p) => {
                const a = p.ativo ? Number(c.por_peso_a ?? 0) * (p.contrato === "clt" ? 1 : 0.5) : 0;
                const b = p.ativo && p.comercial && p.contrato === "clt" ? Number(c.por_comercial_b ?? 0) : 0;
                return (
                  <tr key={p.nome} className={p.ativo ? undefined : "mudo"}>
                    <td>
                      <input type="checkbox" checked={p.ativo} onChange={() => alternar(p)}
                        aria-label={(p.ativo ? "Tirar " : "Incluir ") + p.nome + " da divisão"} />
                    </td>
                    <td>{p.nome}</td>
                    <td className="mudo">{p.area}</td>
                    <td className="mudo">{p.contrato === "clt" ? "CLT · peso 1" : "MEI · peso 0,5"}</td>
                    <td className="n">{brl(a, 2)}</td>
                    <td className="n">{b ? brl(b, 2) : "-"}</td>
                    <td className="n"><b>{brl(a + b, 2)}</b></td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td /><td>Total</td><td /><td className="mudo num">{num(c.pesos)} de peso · {num(c.comerciais)} comerciais</td>
                <td className="n">{brl(c.bolo_a, 2)}</td><td className="n">{brl(c.bolo_b, 2)}</td><td className="n"><b>{brl(c.bonus, 2)}</b></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}
