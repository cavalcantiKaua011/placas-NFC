-- =====================================================================
-- Reversão da 003 — USE SOMENTE SE PRECISAR VOLTAR ATRÁS
--
-- ATENÇÃO: apaga os registros de LOTES, o histórico de exportações, a
-- memória de códigos emitidos e as marcações de NFC. As plaquinhas, os
-- clientes, os destinos e os acessos NÃO são apagados: as unidades criadas
-- por lotes continuam existindo como plaquinhas comuns.
--
-- Antes: publique de volta a versão anterior do site (a versão nova usa
-- estas estruturas) e rode supabase/verificacao_integridade.sql.
-- Se já existem lotes enviados à gráfica, exporte antes a lista de códigos
-- por lote (painel → lote → "Baixar lista de códigos"), senão a
-- rastreabilidade se perde.
-- =====================================================================

begin;

drop view if exists public.vw_lotes;

drop function if exists public.criar_lote(integer, jsonb, text, text, numeric, text);
drop function if exists public.configurar_plaquinha(uuid, uuid, jsonb, text, text, text);

drop trigger if exists trg_codigo_ja_emitido on public.plaquinhas;
drop trigger if exists trg_registrar_codigo_emitido on public.plaquinhas;
drop trigger if exists trg_proteger_plaquinha_de_lote on public.plaquinhas;
drop function if exists public.reservar_codigo_emitido();
drop function if exists public.proteger_plaquinha_de_lote();

-- Funções e gatilhos voltam ao texto da 002.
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
  return new;
end;
$$;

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
  return new;
end;
$$;

drop trigger if exists trg_log_evento_plaquinha on public.plaquinhas;
create trigger trg_log_evento_plaquinha
  after insert or update of status, cliente_id, data_venda, valor_venda on public.plaquinhas
  for each row execute function public.log_evento_plaquinha();

-- A view precisa ser recriada sem as colunas novas (não dá para remover coluna com "replace").
drop view if exists public.vw_plaquinhas;
create view public.vw_plaquinhas
with (security_invoker = true) as
select
  p.id, p.codigo, p.url_permanente, p.status, p.data_venda, p.valor_venda, p.total_leituras,
  p.ultimo_acesso, p.data_criacao, p.cliente_id, c.nome_empresa, c.responsavel, c.whatsapp,
  cfg.destino_tipo, cfg.destino_url, p.codigo_publico
from public.plaquinhas p
left join public.clientes c on c.id = p.cliente_id
left join public.configuracoes cfg on cfg.plaque_id = p.id;
revoke all on public.vw_plaquinhas from anon;
grant select on public.vw_plaquinhas to authenticated;

delete from public.plaquinha_eventos where tipo = 'nfc';
alter table public.plaquinha_eventos drop constraint if exists plaquinha_eventos_tipo_check;
alter table public.plaquinha_eventos
  add constraint plaquinha_eventos_tipo_check
  check (tipo in ('criada', 'cliente', 'destino', 'status', 'venda'));

alter table public.plaquinhas drop constraint if exists plaquinhas_nfc_coerente;
alter table public.plaquinhas drop constraint if exists plaquinhas_nfc_metodo_check;
alter table public.plaquinhas drop constraint if exists plaquinhas_arte_formato;
drop index if exists public.plaquinhas_lote_idx;
alter table public.plaquinhas
  drop column if exists nfc_verificado,
  drop column if exists nfc_metodo,
  drop column if exists nfc_gravado_em,
  drop column if exists arte,
  drop column if exists lote_id;

drop table if exists public.lote_exportacoes;
drop table if exists public.lotes;
drop table if exists public.codigos_emitidos;
drop sequence if exists public.lote_seq;

commit;
