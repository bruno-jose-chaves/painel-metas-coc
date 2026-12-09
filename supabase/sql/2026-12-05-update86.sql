-- Update 86 · 05/12/2026 · saúde das fontes, carga do cron e resumo que não saiu
-- Já aplicado no banco. Este arquivo é o registro.

-- 1. painel_saude_fontes_aberto()
--    a) "Planilha comercial" passa a medir a última sincronização OK do Apps Script
--       (public.sincronizacoes, fonte like 'planilha:%'), limite 60 min.
--       Antes media a última venda alterada: sem venda nova, a fonte parecia parada.
--    b) Nova fonte "Etiquetas do Pigeon (webhook)": max(conversas_eventos.recebido_em),
--       limite 1440 min. O webhook parou em 23/11 20:19 e ninguém percebeu.
--    c) Regex do limite das rotinas aceita horário com deslocamento ('8-59/15').

-- 2. Cron escalonado (tudo disparava no minuto :00 e o resumo de 04/12 morreu com
--    "job startup timeout"):
select cron.alter_job(job_id := 5,  schedule := '2-59/5 * * * *');   -- pigeon-mensagens
select cron.alter_job(job_id := 3,  schedule := '6-59/10 * * * *');  -- pigeon-sync
select cron.alter_job(job_id := 10, schedule := '3-59/10 * * * *');  -- insights
select cron.alter_job(job_id := 18, schedule := '9-59/10 * * * *');  -- alerta-fontes
select cron.alter_job(job_id := 4,  schedule := '8-59/15 * * * *');  -- classificar-leads
select cron.alter_job(job_id := 9,  schedule := '4-59/20 * * * *');  -- conversas-mv
select cron.alter_job(job_id := 2,  schedule := '11-59/20 * * * *'); -- cruzar-vendas
select cron.alter_job(job_id := 20, schedule := '1 23 * * *');       -- resumo-vendedores
select cron.alter_job(job_id := 8,  schedule := '6,16 23 * * *');    -- resumo-whats-conferir (2 checagens)

-- 3. conferir_resumo_whats(): se não houve envio hoje, dispara o resumo na hora;
--    a checagem das 20:16 avalia a resposta do n8n.

-- 4. resumo_do_vendedor(): bloco final "*Time todo*" (dia e semana, matrículas e R$).
