-- =====================================================================
-- Limpeza de dados legados (LGPD, item B6 da auditoria de 03/12/2026)
--
-- NÃO RODAR SEM AUTORIZAÇÃO. Operação destrutiva e sem volta.
--
-- A versão 1 do sistema gravava o IP e o user-agent completos em
-- public.acessos. Desde a 002 só guardamos o hash diário do IP (ip_hash) e o
-- tipo de aparelho. Este script apaga os valores antigos, mantendo as leituras.
--
-- Passo 1 (só leitura): quantas linhas têm IP antigo.
--   select count(*) from public.acessos where ip is not null or user_agent is not null;
--
-- Passo 2: rodar o bloco abaixo. O número de linhas afetadas tem de bater com o Passo 1.
-- =====================================================================

begin;

update public.acessos
set ip = null, user_agent = null
where ip is not null or user_agent is not null;

commit;
