-- =====================================================================
-- Verificação de integridade (somente leitura)
--
-- Rode ANTES e DEPOIS de qualquer migração e compare as duas saídas.
-- Guarde a saída de "antes" (copie para um arquivo de texto).
--
-- Tem de ficar IDÊNTICO antes e depois da 003:
--   todas as linhas "impressao_digital" e todas as contagens das tabelas
--   plaquinhas, clientes, configuracoes e acessos.
-- Tem de ser sempre ZERO:
--   todas as linhas "problema".
-- =====================================================================

select 'contagem' as tipo, 'plaquinhas' as item, count(*)::text as valor from public.plaquinhas
union all select 'contagem', 'plaquinhas aguardando', count(*)::text from public.plaquinhas where status = 'aguardando'
union all select 'contagem', 'plaquinhas ativas', count(*)::text from public.plaquinhas where status = 'ativa'
union all select 'contagem', 'plaquinhas desativadas', count(*)::text from public.plaquinhas where status = 'desativada'
union all select 'contagem', 'plaquinhas com cliente', count(*)::text from public.plaquinhas where cliente_id is not null
union all select 'contagem', 'clientes', count(*)::text from public.clientes
union all select 'contagem', 'destinos configurados', count(*)::text from public.configuracoes
union all select 'contagem', 'acessos', count(*)::text from public.acessos
union all select 'contagem', 'soma total_leituras', coalesce(sum(total_leituras), 0)::text from public.plaquinhas

-- Impressões digitais: mudam se QUALQUER identificador, status, vínculo ou destino mudar.
union all
select 'impressao_digital', 'plaquinhas (id, codigo, codigo_publico, url, status, cliente, leituras)',
       coalesce(md5(string_agg(
         concat_ws('|', id, codigo, codigo_publico, url_permanente, status, cliente_id, total_leituras, data_criacao),
         ';' order by id)), 'vazio')
  from public.plaquinhas
union all
select 'impressao_digital', 'clientes',
       coalesce(md5(string_agg(concat_ws('|', id, nome_empresa, responsavel, whatsapp, data_criacao), ';' order by id)), 'vazio')
  from public.clientes
union all
select 'impressao_digital', 'destinos',
       coalesce(md5(string_agg(concat_ws('|', plaque_id, destino_tipo, destino_valor, destino_url), ';' order by plaque_id)), 'vazio')
  from public.configuracoes
union all
select 'impressao_digital', 'acessos',
       coalesce(md5(string_agg(concat_ws('|', id, plaque_id, data_hora), ';' order by id)), 'vazio')
  from public.acessos

-- Problemas: qualquer número diferente de zero precisa ser investigado antes de produzir.
union all
select 'problema', 'codigo_publico repetido', count(*)::text
  from (select codigo_publico from public.plaquinhas group by codigo_publico having count(*) > 1) d
union all
select 'problema', 'etiqueta interna repetida', count(*)::text
  from (select codigo from public.plaquinhas group by codigo having count(*) > 1) d
union all
select 'problema', 'plaquinha ativa sem destino https', count(*)::text
  from public.plaquinhas p
  left join public.configuracoes c on c.plaque_id = p.id
 where p.status = 'ativa' and (c.destino_url is null or c.destino_url !~ '^https://')
union all
select 'problema', 'destino sem plaquinha', count(*)::text
  from public.configuracoes c
 where not exists (select 1 from public.plaquinhas p where p.id = c.plaque_id)
union all
select 'problema', 'url_permanente diferente do codigo_publico', count(*)::text
  from public.plaquinhas
 where url_permanente is not null and url_permanente !~ ('/r/' || codigo_publico || '$')
order by 1, 2;
