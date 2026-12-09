-- Update 87 · 09/12/2026 · webhook do Pigeon à prova de queda, alertas novos e banco mais leve
-- Já aplicado no banco. Este arquivo é o registro.

-- B54. Tabela de falhas do webhook de conversas. A função conversas-ingest (v5)
-- grava aqui tudo o que não conseguiu gravar, responde 200 ao Pigeon (que desliga
-- o webhook sozinho quando recebe erro) e regrava a fila na próxima chamada boa.
-- Só chave errada continua respondendo 401. A chave nunca é guardada, só o sha256.
create table if not exists public.webhook_falhas (
  id bigint generated always as identity primary key,
  recebido_em timestamptz not null default now(),
  origem text,
  etapa text not null,          -- chave | corpo | gravacao | excecao
  motivo text,
  corpo jsonb,
  chave_hash text,
  situacao text not null default 'pendente', -- pendente | reprocessado | descartado
  reprocessado_em timestamptz
);
alter table public.webhook_falhas enable row level security;
create index if not exists webhook_falhas_pend on public.webhook_falhas (id) where situacao = 'pendente';

-- B56. Minutos até N dias úteis depois (sábado e domingo não contam).
create or replace function public.minutos_ate_dias_uteis(p_de timestamptz, p_dias int)
returns int language sql stable set search_path to '' as $$
  select (extract(epoch from (
    (select d from generate_series(p_de, p_de + interval '30 days', interval '1 day') d
      where extract(isodow from d) < 6 and d > p_de
      order by d offset greatest(p_dias,1) - 1 limit 1) - p_de)) / 60)::int
$$;

-- painel_saude_fontes_aberto() (editada por replace no corpo):
--   B55  "Etiquetas do Pigeon (webhook)" com limite 360: atenção em 6h, fora e alerta em 12h.
--   B54  a mesma fonte fica "fora" se houver falha pendente há mais de 30 minutos.
--   B56  nova fonte "Matrículas lançadas na planilha": max(vendas.criado_em),
--        atenção depois de 2 dias úteis sem matrícula nova, fora depois do dobro.

-- B57. classificar-leads só nos últimos 120 dias (56 s para 11 s) e uma passada
-- completa de madrugada, para a compra de lead antigo continuar entrando.
select cron.alter_job(job_id := 4, command := 'select public.classificar_leads((current_date - 120)::date)');
select cron.schedule('classificar-leads-completo', '43 6 * * *', $c$select public.classificar_leads('2026-01-01')$c$);

-- Relatório do vendedor ativado para João e Márcia.
update privado.resumo_vendedores set ativo = true;
