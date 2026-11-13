-- =====================================================================
-- Checagem de compatibilidade ANTES da 003 (somente leitura)
--
-- Confere se o banco de produção está no estado que a 003 espera
-- (001 + 002 aplicadas, sem 003 parcial). Todas as linhas têm de dizer
-- "ok". Qualquer "PARAR" significa: não rode a 003, mande a saída.
-- =====================================================================

with
colunas_view as (
  select string_agg(attname, ',' order by attnum) as lista
    from pg_attribute
   where attrelid = 'public.vw_plaquinhas'::regclass and attnum > 0 and not attisdropped
),
checks as (
  select 1 as ordem, '002 aplicada (plaquinhas.codigo_publico existe)' as checagem,
         exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'plaquinhas' and column_name = 'codigo_publico') as passou,
         '' as detalhe
  union all
  select 2, '002 aplicada (tabela plaquinha_eventos existe)',
         to_regclass('public.plaquinha_eventos') is not null, ''
  union all
  select 3, 'funções que a 003 usa existem (is_admin, proteger_codigos, log_evento_plaquinha, resolver_redirect)',
         (select count(distinct proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and proname in ('is_admin', 'proteger_codigos', 'log_evento_plaquinha', 'resolver_redirect')) = 4, ''
  union all
  select 4, 'vw_plaquinhas tem exatamente as colunas da 002, na mesma ordem',
         (select lista from colunas_view) =
           'id,codigo,url_permanente,status,data_venda,valor_venda,total_leituras,ultimo_acesso,data_criacao,cliente_id,nome_empresa,responsavel,whatsapp,destino_tipo,destino_url,codigo_publico',
         (select lista from colunas_view)
  union all
  select 5, 'restrição de tipo do histórico tem o nome esperado (plaquinha_eventos_tipo_check)',
         exists (select 1 from pg_constraint where conname = 'plaquinha_eventos_tipo_check'
                    and conrelid = 'public.plaquinha_eventos'::regclass),
         coalesce((select string_agg(conname, ', ') from pg_constraint
                    where conrelid = 'public.plaquinha_eventos'::regclass and contype = 'c'), '')
  union all
  select 6, 'nenhum objeto da 003 existe ainda (sem aplicação parcial)',
         to_regclass('public.lotes') is null and to_regclass('public.lote_exportacoes') is null
           and to_regclass('public.codigos_emitidos') is null
           and not exists (select 1 from information_schema.columns
                            where table_schema = 'public' and table_name = 'plaquinhas'
                              and column_name in ('lote_id', 'arte', 'nfc_gravado_em', 'nfc_metodo', 'nfc_verificado')),
         ''
  union all
  select 7, 'nenhum código público repetido (a 003 registra cada código como emitido)',
         not exists (select 1 from public.plaquinhas group by codigo_publico having count(*) > 1), ''
  union all
  select 8, 'nenhum código público vazio',
         not exists (select 1 from public.plaquinhas where codigo_publico is null or codigo_publico = ''), ''
  union all
  select 9, 'extensão pgcrypto/gen_random_uuid disponível',
         exists (select 1 from pg_proc where proname = 'gen_random_uuid'), ''
  union all
  select 10, 'cópia de segurança backup_pre_003 existe',
         to_regclass('backup_pre_003.plaquinhas') is not null
           and to_regclass('backup_pre_003.sobre') is not null,
         ''
)
select ordem, checagem, case when passou then 'ok' else 'PARAR' end as resultado, detalhe
  from checks
 order by ordem;
