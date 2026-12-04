-- =====================================================================
-- Retenção (LGPD) — apaga leituras de plaquinhas com mais de 24 meses
--
-- NÃO RODAR SEM AUTORIZAÇÃO. Operação destrutiva e sem volta.
-- Rotina sugerida: uma vez por ano, no SQL Editor do Supabase.
-- Antes: rode supabase/verificacao_integridade.sql e guarde o resultado.
--
-- Passo 1 (só leitura): quantas linhas sairiam.
--   select count(*) from public.acessos where data_hora < now() - interval '24 months';
--
-- Passo 2: rodar o bloco abaixo. O número de linhas afetadas tem de bater com o Passo 1.
-- =====================================================================

begin;

delete from public.acessos
where data_hora < now() - interval '24 months';

commit;
