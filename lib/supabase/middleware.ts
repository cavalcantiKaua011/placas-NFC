import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

type CookieToSet = { name: string; value: string; options: CookieOptions };

/**
 * Renova a sessão do Supabase e devolve o usuário logado (ou null) e o nível
 * de autenticação da sessão (aal1 = só senha; aal2 = senha + código TOTP).
 * Padrão recomendado pelo @supabase/ssr 0.5+ (getAll/setAll).
 */
export async function updateSession(request: NextRequest, url: string, anonKey: string) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let aal: string | null = null;
  if (user) {
    // Lê o nível do próprio token da sessão (sem consulta extra ao servidor).
    const { data } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    aal = data?.currentLevel ?? null;
  }

  return { response, user, aal };
}
