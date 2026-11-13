-- =====================================================================
-- Cópia de segurança ANTES da 003 (não altera nenhuma tabela existente)
--
-- Cria o schema "backup_pre_003" com uma cópia de cada tabela do sistema.
-- Esse schema não é exposto pela API (o Supabase só expõe "public") e
-- ninguém além do dono do banco consegue ler.
--
-- Rode UMA vez no SQL Editor. Se o schema já existir, o script para com
-- erro e não sobrescreve nada (de propósito).
--
-- Conferência: a última consulta compara a cópia com as tabelas vivas.
-- Todas as linhas têm de dizer "igual". Se alguma disser "DIFERENTE",
-- não siga para a 003.
--
-- Recuperação (só se um dia for preciso, linha a linha e sem apagar nada):
--   insert into public.<tabela> select * from backup_pre_003.<tabela>
--   on conflict do nothing;
-- =====================================================================

begin;

create schema backup_pre_003;
revoke all on schema backup_pre_003 from public, anon, authenticated;

create table backup_pre_003.admins             as table public.admins;
create table backup_pre_003.clientes           as table public.clientes;
create table backup_pre_003.plaquinhas         as table public.plaquinhas;
create table backup_pre_003.configuracoes      as table public.configuracoes;
create table backup_pre_003.acessos            as table public.acessos;
create table backup_pre_003.plaquinha_eventos  as table public.plaquinha_eventos;

create table backup_pre_003.sequencias as
select 'plaquinha_seq' as nome, last_value from public.plaquinha_seq;

create table backup_pre_003.sobre as
select now() as feito_em, 'antes da migração 003_lotes_nfc' as motivo;

commit;

-- Conferência da cópia
select t.tabela,
       t.vivas, t.copia,
       case when t.md5_vivas = t.md5_copia then 'igual' else 'DIFERENTE' end as resultado
from (
  select 'plaquinhas' as tabela,
         (select count(*) from public.plaquinhas) as vivas,
         (select count(*) from backup_pre_003.plaquinhas) as copia,
         (select md5(string_agg(x::text, ';' order by x.id)) from public.plaquinhas x) as md5_vivas,
         (select md5(string_agg(x::text, ';' order by x.id)) from backup_pre_003.plaquinhas x) as md5_copia
  union all
  select 'clientes',
         (select count(*) from public.clientes), (select count(*) from backup_pre_003.clientes),
         (select md5(string_agg(x::text, ';' order by x.id)) from public.clientes x),
         (select md5(string_agg(x::text, ';' order by x.id)) from backup_pre_003.clientes x)
  union all
  select 'configuracoes',
         (select count(*) from public.configuracoes), (select count(*) from backup_pre_003.configuracoes),
         (select md5(string_agg(x::text, ';' order by x.plaque_id)) from public.configuracoes x),
         (select md5(string_agg(x::text, ';' order by x.plaque_id)) from backup_pre_003.configuracoes x)
  union all
  select 'acessos',
         (select count(*) from public.acessos), (select count(*) from backup_pre_003.acessos),
         (select md5(string_agg(x::text, ';' order by x.id)) from public.acessos x where x.id <= (select max(id) from backup_pre_003.acessos)),
         (select md5(string_agg(x::text, ';' order by x.id)) from backup_pre_003.acessos x)
  union all
  select 'plaquinha_eventos',
         (select count(*) from public.plaquinha_eventos), (select count(*) from backup_pre_003.plaquinha_eventos),
         (select md5(string_agg(x::text, ';' order by x.id)) from public.plaquinha_eventos x where x.id <= (select max(id) from backup_pre_003.plaquinha_eventos)),
         (select md5(string_agg(x::text, ';' order by x.id)) from backup_pre_003.plaquinha_eventos x)
  union all
  select 'admins',
         (select count(*) from public.admins), (select count(*) from backup_pre_003.admins),
         (select md5(string_agg(x::text, ';' order by x::text)) from public.admins x),
         (select md5(string_agg(x::text, ';' order by x::text)) from backup_pre_003.admins x)
) t;
