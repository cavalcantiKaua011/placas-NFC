-- =====================================================================
-- Reversão da 004 — USE SOMENTE SE PRECISAR VOLTAR ATRÁS
--
-- Volta public.is_admin() ao texto da 002: basta estar em public.admins,
-- sem exigir o segundo fator (aal2) no banco. Não apaga dados.
--
-- Use, por exemplo, se um administrador perdeu o celular e ficou sem acesso
-- (o fator também pode ser removido em Authentication > Users > usuário >
-- Multi-Factor, o que é preferível a reverter esta migration).
-- =====================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

comment on function public.is_admin() is null;
