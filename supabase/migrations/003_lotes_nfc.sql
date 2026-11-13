-- =====================================================================
-- 003 — Lotes de produção, preparação NFC e configuração atômica
--       (NÃO destrutiva)
--
-- Rode UMA vez no SQL Editor do Supabase, depois do 002.
-- Antes e depois, rode supabase/verificacao_integridade.sql e compare os
-- resultados: as impressões digitais de plaquinhas, clientes, destinos e
-- acessos têm de ser idênticas.
--
-- O que NÃO muda: nenhuma linha existente é apagada ou reescrita; códigos,
-- destinos, status, vínculos e leituras ficam como estão. A rota pública
-- (resolver_redirect) não é tocada. A versão anterior do site continua
-- funcionando com este banco, então a ordem segura é: 003 primeiro, deploy
-- depois.
--
-- O que entra:
--  1. lotes + lote_exportacoes → rastreabilidade de produção.
--  2. plaquinhas.lote_id / arte → cada unidade sabe o lote e o modelo de arte.
--  3. plaquinhas.nfc_* → registro de gravação do chip (pendente / gravado,
--     por qual método, com ou sem leitura de conferência).
--  4. codigos_emitidos → memória permanente de todo código já emitido. Um
--     código excluído NUNCA volta a ser emitido ou importado.
--  5. Plaquinha de lote não pode ser excluída (use "Desativar").
--  6. criar_lote() → cria o lote e todas as unidades numa única transação,
--     com chave de idempotência (repetir o pedido devolve o mesmo lote).
--  7. configurar_plaquinha() → cliente + destino + ativação numa única
--     transação (antes eram três gravações separadas).
--  8. Views: vw_plaquinhas (colunas novas no fim) e vw_lotes.
--
-- Reversão: supabase/reversao/003_reversao.sql
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Lotes de produção
-- ---------------------------------------------------------------------
create sequence if not exists public.lote_seq start 1;

create table if not exists public.lotes (
  id                  uuid primary key default gen_random_uuid(),
  codigo              text not null unique,
  quantidade          integer not null check (quantidade between 1 and 1000),
  -- [{"arte": "google_azul", "quantidade": 50}, ...] na ordem escolhida
  distribuicao        jsonb not null check (jsonb_typeof(distribuicao) = 'array'),
  formato_cm          numeric(5, 2) not null default 10 check (formato_cm > 0),
  status              text not null default 'gerado'
                      check (status in ('gerado', 'exportado', 'enviado', 'recebido', 'cancelado')),
  chave_idempotencia  text not null unique check (length(chave_idempotencia) between 8 and 80),
  observacoes         text,
  criado_por          uuid default auth.uid(),
  criado_em           timestamptz not null default now()
);

create table if not exists public.lote_exportacoes (
  id            bigint generated always as identity primary key,
  lote_id       uuid not null references public.lotes (id) on delete restrict,
  arquivo_nome  text not null,
  sha256        text not null,
  unidades      integer not null,
  paginas       integer not null,
  layout        text not null,
  cartao_cm     numeric(5, 2) not null,
  aprovado      boolean not null,
  autor         uuid default auth.uid(),
  criado_em     timestamptz not null default now()
);

create index if not exists lote_exportacoes_lote_idx on public.lote_exportacoes (lote_id, criado_em desc);

alter table public.lotes            enable row level security;
alter table public.lote_exportacoes enable row level security;

drop policy if exists "admin total lotes" on public.lotes;
create policy "admin total lotes" on public.lotes
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

drop policy if exists "admin le exportacoes" on public.lote_exportacoes;
create policy "admin le exportacoes" on public.lote_exportacoes
  for select to authenticated using ((select public.is_admin()));

drop policy if exists "admin registra exportacoes" on public.lote_exportacoes;
create policy "admin registra exportacoes" on public.lote_exportacoes
  for insert to authenticated with check ((select public.is_admin()));
-- Sem update/delete: o histórico de exportações é só de acréscimo.

-- ---------------------------------------------------------------------
-- 2 e 3. Plaquinhas: lote, arte e gravação NFC
-- ---------------------------------------------------------------------
alter table public.plaquinhas add column if not exists lote_id uuid references public.lotes (id) on delete restrict;
alter table public.plaquinhas add column if not exists arte text;
alter table public.plaquinhas add column if not exists nfc_gravado_em timestamptz;
alter table public.plaquinhas add column if not exists nfc_metodo text;
alter table public.plaquinhas add column if not exists nfc_verificado boolean not null default false;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'plaquinhas_arte_formato') then
    alter table public.plaquinhas
      add constraint plaquinhas_arte_formato check (arte is null or arte ~ '^[a-z0-9_]{1,40}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'plaquinhas_nfc_metodo_check') then
    alter table public.plaquinhas
      add constraint plaquinhas_nfc_metodo_check
      check (nfc_metodo is null or nfc_metodo in ('web_nfc', 'app_externo', 'fornecedor'));
  end if;
  -- "gravado" sempre vem com data e método; "pendente" não tem nenhum dos dois.
  if not exists (select 1 from pg_constraint where conname = 'plaquinhas_nfc_coerente') then
    alter table public.plaquinhas
      add constraint plaquinhas_nfc_coerente
      check ((nfc_gravado_em is null) = (nfc_metodo is null)
             and (nfc_verificado = false or nfc_gravado_em is not null));
  end if;
end $$;

create index if not exists plaquinhas_lote_idx on public.plaquinhas (lote_id);

-- ---------------------------------------------------------------------
-- 4. Códigos emitidos: um código nunca é reaproveitado
-- ---------------------------------------------------------------------
create table if not exists public.codigos_emitidos (
  codigo_publico  text primary key,
  emitido_em      timestamptz not null default now()
);

alter table public.codigos_emitidos enable row level security;

drop policy if exists "admin le codigos emitidos" on public.codigos_emitidos;
create policy "admin le codigos emitidos" on public.codigos_emitidos
  for select to authenticated using ((select public.is_admin()));
-- Sem policy de escrita: só os triggers abaixo gravam.

insert into public.codigos_emitidos (codigo_publico, emitido_em)
select p.codigo_publico, p.data_criacao from public.plaquinhas p
on conflict (codigo_publico) do nothing;

-- SECURITY DEFINER: precisa ler/gravar codigos_emitidos, que não tem policy
-- de escrita. Não recebe parâmetros além da própria linha.
create or replace function public.reservar_codigo_emitido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_when = 'BEFORE' then
    if exists (select 1 from public.codigos_emitidos e where e.codigo_publico = new.codigo_publico) then
      raise exception 'O código % já foi emitido e não pode ser reutilizado.', new.codigo_publico
        using errcode = 'unique_violation';
    end if;
    return new;
  end if;
  insert into public.codigos_emitidos (codigo_publico) values (new.codigo_publico);
  return new;
end;
$$;

drop trigger if exists trg_codigo_ja_emitido on public.plaquinhas;
create trigger trg_codigo_ja_emitido
  before insert on public.plaquinhas
  for each row execute function public.reservar_codigo_emitido();

drop trigger if exists trg_registrar_codigo_emitido on public.plaquinhas;
create trigger trg_registrar_codigo_emitido
  after insert on public.plaquinhas
  for each row execute function public.reservar_codigo_emitido();

-- ---------------------------------------------------------------------
-- 5. Plaquinha de lote não é excluída
-- ---------------------------------------------------------------------
create or replace function public.proteger_plaquinha_de_lote()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.lote_id is not null then
    raise exception 'Plaquinha de lote de produção não pode ser excluída. Use "Desativar".'
      using errcode = 'check_violation';
  end if;
  return old;
end;
$$;

drop trigger if exists trg_proteger_plaquinha_de_lote on public.plaquinhas;
create trigger trg_proteger_plaquinha_de_lote
  before delete on public.plaquinhas
  for each row execute function public.proteger_plaquinha_de_lote();

-- O lote e a arte de uma plaquinha também não mudam depois de definidos.
create or replace function public.proteger_codigos()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.codigo is distinct from old.codigo
     or new.codigo_publico is distinct from old.codigo_publico then
    raise exception 'O código de uma plaquinha não pode ser alterado.'
      using errcode = 'check_violation';
  end if;
  if old.lote_id is not null
     and (new.lote_id is distinct from old.lote_id or new.arte is distinct from old.arte) then
    raise exception 'O lote e a arte de uma plaquinha não podem ser alterados.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Histórico: gravação NFC entra no histórico de alterações
-- ---------------------------------------------------------------------
alter table public.plaquinha_eventos drop constraint if exists plaquinha_eventos_tipo_check;
alter table public.plaquinha_eventos
  add constraint plaquinha_eventos_tipo_check
  check (tipo in ('criada', 'cliente', 'destino', 'status', 'venda', 'nfc'));

create or replace function public.log_evento_plaquinha()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nome text;
begin
  if tg_op = 'INSERT' then
    insert into public.plaquinha_eventos (plaque_id, tipo, descricao)
    values (new.id, 'criada', 'Plaquinha criada');
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.plaquinha_eventos (plaque_id, tipo, descricao)
    values (new.id, 'status',
            'Status: ' || public.status_label(old.status) || ' → ' || public.status_label(new.status));
  end if;

  if new.cliente_id is distinct from old.cliente_id then
    select c.nome_empresa into v_nome from public.clientes c where c.id = new.cliente_id;
    insert into public.plaquinha_eventos (plaque_id, tipo, descricao)
    values (new.id, 'cliente',
            case when new.cliente_id is null then 'Cliente desvinculado'
                 else 'Vinculada ao cliente ' || coalesce(v_nome, '(sem nome)') end);
  end if;

  if new.data_venda is distinct from old.data_venda or new.valor_venda is distinct from old.valor_venda then
    insert into public.plaquinha_eventos (plaque_id, tipo, descricao)
    values (new.id, 'venda', 'Dados da venda atualizados');
  end if;

  if new.nfc_gravado_em is distinct from old.nfc_gravado_em
     or new.nfc_metodo is distinct from old.nfc_metodo
     or new.nfc_verificado is distinct from old.nfc_verificado then
    insert into public.plaquinha_eventos (plaque_id, tipo, descricao)
    values (new.id, 'nfc',
            case
              when new.nfc_gravado_em is null then 'NFC voltou para pendente de gravação'
              else 'NFC gravado ('
                   || case new.nfc_metodo
                        when 'web_nfc' then 'pelo navegador'
                        when 'app_externo' then 'por aplicativo, confirmação manual'
                        when 'fornecedor' then 'pelo fornecedor, confirmação manual'
                        else new.nfc_metodo end
                   || case when new.nfc_verificado then ', conferido por leitura' else '' end
                   || ')'
            end);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_log_evento_plaquinha on public.plaquinhas;
create trigger trg_log_evento_plaquinha
  after insert or update of status, cliente_id, data_venda, valor_venda,
                            nfc_gravado_em, nfc_metodo, nfc_verificado
  on public.plaquinhas
  for each row execute function public.log_evento_plaquinha();

-- ---------------------------------------------------------------------
-- 6. criar_lote(): lote + unidades numa única transação
-- ---------------------------------------------------------------------
-- SECURITY INVOKER: roda com a RLS do administrador logado.
-- Idempotente pela chave: o mesmo pedido repetido (duplo clique, falha de
-- rede, nova tentativa) devolve o lote já criado, sem emitir códigos novos.
create or replace function public.criar_lote(
  p_quantidade    integer,
  p_distribuicao  jsonb,
  p_chave         text,
  p_site_url      text,
  p_formato_cm    numeric default 10,
  p_observacoes   text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_lote    uuid;
  v_seq     bigint;
  v_item    jsonb;
  v_arte    text;
  v_qtd     integer;
  v_soma    integer := 0;
  v_codigo  text;
  v_base    text := pg_catalog.rtrim(pg_catalog.btrim(coalesce(p_site_url, '')), '/');
  v_tentativa integer;
  v_criadas integer;
  i         integer;
begin
  if not public.is_admin() then
    raise exception 'Sem permissão.' using errcode = 'insufficient_privilege';
  end if;
  if p_chave is null or pg_catalog.length(p_chave) not between 8 and 80 then
    raise exception 'Chave do pedido inválida.' using errcode = 'check_violation';
  end if;

  -- Dois pedidos simultâneos com a mesma chave: o segundo espera o primeiro.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_chave, 0));

  select l.id into v_lote from public.lotes l where l.chave_idempotencia = p_chave;
  if v_lote is not null then
    return v_lote;
  end if;

  if p_quantidade is null or p_quantidade not between 1 and 1000 then
    raise exception 'Quantidade do lote deve ser de 1 a 1000.' using errcode = 'check_violation';
  end if;
  if v_base !~ '^https?://[^\s/]+$' then
    raise exception 'Domínio público inválido para a URL permanente.' using errcode = 'check_violation';
  end if;
  if p_distribuicao is null or pg_catalog.jsonb_typeof(p_distribuicao) <> 'array' then
    raise exception 'Distribuição de artes inválida.' using errcode = 'check_violation';
  end if;

  for v_item in select e.value from pg_catalog.jsonb_array_elements(p_distribuicao) e(value) loop
    v_arte := v_item ->> 'arte';
    if v_arte is null or v_arte !~ '^[a-z0-9_]{1,40}$'
       or (v_item ->> 'quantidade') is null or (v_item ->> 'quantidade') !~ '^[0-9]{1,4}$' then
      raise exception 'Distribuição de artes inválida.' using errcode = 'check_violation';
    end if;
    v_soma := v_soma + (v_item ->> 'quantidade')::integer;
  end loop;
  if v_soma <> p_quantidade then
    raise exception 'A soma das artes (%) é diferente do total do lote (%).', v_soma, p_quantidade
      using errcode = 'check_violation';
  end if;
  if (select pg_catalog.count(distinct e.value ->> 'arte') <> pg_catalog.count(*)
        from pg_catalog.jsonb_array_elements(p_distribuicao) e(value)) then
    raise exception 'A mesma arte aparece mais de uma vez na distribuição.' using errcode = 'check_violation';
  end if;

  v_seq := pg_catalog.nextval('public.lote_seq');
  insert into public.lotes (codigo, quantidade, distribuicao, formato_cm, chave_idempotencia, observacoes)
  values ('LOTE-' || pg_catalog.lpad(v_seq::text, 4, '0'), p_quantidade, p_distribuicao,
          coalesce(p_formato_cm, 10), p_chave, nullif(pg_catalog.btrim(coalesce(p_observacoes, '')), ''))
  returning id into v_lote;

  for v_item in select e.value from pg_catalog.jsonb_array_elements(p_distribuicao) e(value) loop
    v_arte := v_item ->> 'arte';
    v_qtd  := (v_item ->> 'quantidade')::integer;
    for i in 1..v_qtd loop
      v_tentativa := 0;
      loop
        v_tentativa := v_tentativa + 1;
        v_codigo := public.gerar_codigo_publico();
        begin
          insert into public.plaquinhas (codigo_publico, url_permanente, status, lote_id, arte)
          values (v_codigo, v_base || '/r/' || v_codigo, 'aguardando', v_lote, v_arte);
          exit;
        exception when unique_violation then
          -- Colisão com um código já emitido (1 em ~850 bilhões): sorteia outro.
          if v_tentativa >= 10 then
            raise;
          end if;
        end;
      end loop;
    end loop;
  end loop;

  -- Conferência final dentro da mesma transação: se não bater, nada é gravado.
  select pg_catalog.count(*) into v_criadas from public.plaquinhas p where p.lote_id = v_lote;
  if v_criadas <> p_quantidade then
    raise exception 'Lote inconsistente: % unidades criadas para % solicitadas.', v_criadas, p_quantidade;
  end if;

  return v_lote;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. configurar_plaquinha(): cliente + destino + ativação, tudo ou nada
-- ---------------------------------------------------------------------
create or replace function public.configurar_plaquinha(
  p_id            uuid,
  p_cliente_id    uuid,
  p_novo_cliente  jsonb,
  p_destino_tipo  text,
  p_destino_valor text,
  p_destino_url   text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cliente uuid := p_cliente_id;
begin
  if not public.is_admin() then
    raise exception 'Sem permissão.' using errcode = 'insufficient_privilege';
  end if;

  perform 1 from public.plaquinhas p where p.id = p_id for update;
  if not found then
    raise exception 'Plaquinha não encontrada.' using errcode = 'no_data_found';
  end if;

  if v_cliente is null then
    if p_novo_cliente is null or pg_catalog.length(coalesce(p_novo_cliente ->> 'nome_empresa', '')) < 2 then
      raise exception 'Informe o cliente.' using errcode = 'check_violation';
    end if;
    insert into public.clientes (nome_empresa, responsavel, whatsapp, observacoes)
    values (p_novo_cliente ->> 'nome_empresa', p_novo_cliente ->> 'responsavel',
            p_novo_cliente ->> 'whatsapp', p_novo_cliente ->> 'observacoes')
    returning id into v_cliente;
  elsif not exists (select 1 from public.clientes c where c.id = v_cliente) then
    raise exception 'Cliente não encontrado.' using errcode = 'no_data_found';
  end if;

  insert into public.configuracoes (plaque_id, destino_tipo, destino_valor, destino_url, atualizado_em)
  values (p_id, p_destino_tipo, p_destino_valor, p_destino_url, now())
  on conflict (plaque_id) do update
    set destino_tipo  = excluded.destino_tipo,
        destino_valor = excluded.destino_valor,
        destino_url   = excluded.destino_url,
        atualizado_em = excluded.atualizado_em;

  update public.plaquinhas
     set cliente_id = v_cliente,
         status     = 'ativa'
   where id = p_id;

  return v_cliente;
end;
$$;

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
revoke all on public.lotes, public.lote_exportacoes, public.codigos_emitidos from anon;
revoke all on sequence public.lote_seq from anon;

grant select, insert, update on public.lotes to authenticated;
grant select, insert on public.lote_exportacoes to authenticated;
grant select on public.codigos_emitidos to authenticated;
grant usage on sequence public.lote_seq to authenticated;

revoke all on function public.reservar_codigo_emitido() from public, anon, authenticated;
revoke all on function public.proteger_plaquinha_de_lote() from public, anon, authenticated;
revoke all on function public.criar_lote(integer, jsonb, text, text, numeric, text) from public, anon;
revoke all on function public.configurar_plaquinha(uuid, uuid, jsonb, text, text, text) from public, anon;
grant execute on function public.criar_lote(integer, jsonb, text, text, numeric, text) to authenticated;
grant execute on function public.configurar_plaquinha(uuid, uuid, jsonb, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Views
-- ---------------------------------------------------------------------
-- Colunas novas SEMPRE no fim: "create or replace view" não aceita reordenar.
create or replace view public.vw_plaquinhas
with (security_invoker = true) as
select
  p.id,
  p.codigo,
  p.url_permanente,
  p.status,
  p.data_venda,
  p.valor_venda,
  p.total_leituras,
  p.ultimo_acesso,
  p.data_criacao,
  p.cliente_id,
  c.nome_empresa,
  c.responsavel,
  c.whatsapp,
  cfg.destino_tipo,
  cfg.destino_url,
  p.codigo_publico,
  p.lote_id,
  l.codigo as lote_codigo,
  p.arte,
  p.nfc_gravado_em,
  p.nfc_metodo,
  p.nfc_verificado
from public.plaquinhas p
left join public.clientes c on c.id = p.cliente_id
left join public.configuracoes cfg on cfg.plaque_id = p.id
left join public.lotes l on l.id = p.lote_id;

create or replace view public.vw_lotes
with (security_invoker = true) as
select
  l.id,
  l.codigo,
  l.quantidade,
  l.distribuicao,
  l.formato_cm,
  l.status,
  l.observacoes,
  l.criado_em,
  coalesce(u.unidades, 0)          as unidades,
  coalesce(u.codigos_distintos, 0) as codigos_distintos,
  coalesce(u.nfc_gravadas, 0)      as nfc_gravadas,
  coalesce(u.vinculadas, 0)        as vinculadas,
  coalesce(u.ativas, 0)            as ativas,
  coalesce(x.exportacoes, 0)       as exportacoes,
  x.ultima_exportacao
from public.lotes l
left join lateral (
  select count(*)                                          as unidades,
         count(distinct p.codigo_publico)                  as codigos_distintos,
         count(*) filter (where p.nfc_gravado_em is not null) as nfc_gravadas,
         count(*) filter (where p.cliente_id is not null)  as vinculadas,
         count(*) filter (where p.status = 'ativa')        as ativas
    from public.plaquinhas p
   where p.lote_id = l.id
) u on true
left join lateral (
  select count(*) as exportacoes, max(e.criado_em) as ultima_exportacao
    from public.lote_exportacoes e
   where e.lote_id = l.id
) x on true;

revoke all on public.vw_plaquinhas, public.vw_lotes from anon;
grant select on public.vw_plaquinhas, public.vw_lotes to authenticated;

commit;
