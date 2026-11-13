-- =====================================================================
-- Comparação DEPOIS da 003 (somente leitura)
--
-- Compara cada linha viva com a cópia feita por backup_pre_003.sql.
-- Ignora só o que é esperado mudar:
--   * as 5 colunas novas da 003 (lote_id, arte, nfc_*), que começam vazias;
--   * total_leituras / ultimo_acesso, que sobem quando um cliente lê a placa;
--   * acessos e eventos registrados depois da cópia (são linhas novas).
-- Todas as linhas têm de dizer "ok".
-- =====================================================================

with
novas as (select array['lote_id', 'arte', 'nfc_gravado_em', 'nfc_metodo', 'nfc_verificado'] as c),
plaq as (
  select b.id,
         (to_jsonb(b) - array['total_leituras', 'ultimo_acesso']) as antes,
         (to_jsonb(p) - (select c from novas) - array['total_leituras', 'ultimo_acesso']) as depois,
         b.total_leituras as leit_antes, p.total_leituras as leit_depois,
         p.lote_id, p.arte, p.nfc_gravado_em, p.nfc_metodo, p.nfc_verificado
    from backup_pre_003.plaquinhas b
    left join public.plaquinhas p on p.id = b.id
),
checks as (
  select 1 as ordem, 'nenhuma plaquinha sumiu' as checagem,
         (select count(*) from plaq where depois is null) as qtd_problema
  union all
  select 2, 'nenhuma plaquinha mudou código, URL, status, cliente, venda ou data',
         (select count(*) from plaq where depois is not null and antes <> depois)
  union all
  select 3, 'nenhuma contagem de leituras diminuiu',
         (select count(*) from plaq where leit_depois < leit_antes)
  union all
  select 4, 'colunas novas vazias nas plaquinhas antigas (sem lote, sem arte, NFC pendente)',
         (select count(*) from plaq where lote_id is not null or arte is not null or nfc_gravado_em is not null
                                       or nfc_metodo is not null or nfc_verificado)
  union all
  select 5, 'nenhum cliente sumiu ou mudou',
         (select count(*) from backup_pre_003.clientes b left join public.clientes c on c.id = b.id
           where c.id is null or to_jsonb(b) <> to_jsonb(c))
  union all
  select 6, 'nenhum destino sumiu ou mudou',
         (select count(*) from backup_pre_003.configuracoes b left join public.configuracoes c on c.plaque_id = b.plaque_id
           where c.plaque_id is null or to_jsonb(b) <> to_jsonb(c))
  union all
  select 7, 'nenhum acesso antigo sumiu ou mudou',
         (select count(*) from backup_pre_003.acessos b left join public.acessos a on a.id = b.id
           where a.id is null or to_jsonb(b) <> to_jsonb(a))
  union all
  select 8, 'nenhum evento antigo do histórico sumiu ou mudou',
         (select count(*) from backup_pre_003.plaquinha_eventos b left join public.plaquinha_eventos e on e.id = b.id
           where e.id is null or to_jsonb(b) <> to_jsonb(e))
  union all
  select 9, 'nenhum administrador sumiu',
         (select count(*) from backup_pre_003.admins b left join public.admins a on a.user_id = b.user_id where a.user_id is null)
  union all
  select 10, 'todo código antigo está registrado como emitido',
         (select count(*) from backup_pre_003.plaquinhas b
           where not exists (select 1 from public.codigos_emitidos e where e.codigo_publico = b.codigo_publico))
  union all
  select 11, 'nenhum lote criado pela migração (lotes só pelo painel)',
         (select count(*) from public.lotes)
)
select ordem, checagem, case when qtd_problema = 0 then 'ok' else 'PROBLEMA' end as resultado, qtd_problema
  from checks
union all
select 100, 'informativo: plaquinhas antes / depois',
       (select count(*) from backup_pre_003.plaquinhas)::text || ' / ' || (select count(*) from public.plaquinhas)::text, null
union all
select 101, 'informativo: acessos novos desde a cópia (leituras de clientes durante a janela)',
       ((select count(*) from public.acessos) - (select count(*) from backup_pre_003.acessos))::text, null
order by 1;
