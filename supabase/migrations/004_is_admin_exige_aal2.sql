-- =====================================================================
-- 004 — is_admin() só vale com segundo fator (2FA / aal2)
--
-- NÃO APLICAR EM PRODUÇÃO SEM TESTAR NA HOMOLOGAÇÃO.
--
-- Ordem segura:
--  1. Supabase > Authentication > Multi-Factor: ligar TOTP.
--  2. Publicar o site com a tela /login/2fa (branch seguranca-2026-12).
--  3. Cada administrador entra uma vez e cadastra o app autenticador.
--  4. Só então rodar este arquivo (primeiro na homologação, depois em produção).
--
-- Efeito: todas as regras de RLS que usam public.is_admin() passam a exigir
-- que o token da sessão tenha "aal" = "aal2". Uma senha vazada sozinha não
-- lê nem altera mais nada no banco, mesmo chamando a API do Supabase direto.
--
-- A rota pública /r/CODIGO (resolver_redirect) não usa is_admin() e não muda.
-- Permissões (grant/revoke) da função são mantidas pelo "create or replace".
--
-- Reversão: supabase/reversao/004_reversao.sql
-- =====================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
     and coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$$;

comment on function public.is_admin() is
  'Administrador cadastrado em public.admins E sessão com 2FA (aal2). Migration 004.';
