import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
import { DEMO_COOKIE } from '@/lib/demo-cookie';
import { destinoSeguro } from '@/lib/destino-login';
import { decidirRotaMiddleware } from '@/lib/mfa';

/**
 * Protege /painel/*. A verificação de ADMIN (tabela public.admins) é feita no
 * servidor (layout e Server Actions) e no banco (RLS). Aqui checamos se há
 * sessão e se ela já passou pelo segundo fator (aal2), para redirecionar cedo
 * ao login ou à tela do código do app autenticador (/login/2fa).
 */
export async function middleware(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const isPainel = path === '/painel' || path.startsWith('/painel/');

  const redirectTo = (pathname: string) => {
    const url = request.nextUrl.clone();
    // Guarda para onde a pessoa ia (ex.: /painel/configurar?codigo=...), para voltar depois do login.
    const destino = pathname === '/login' && isPainel && path !== '/painel' ? `${path}${request.nextUrl.search}` : '';
    url.pathname = pathname;
    url.search = destino ? `?next=${encodeURIComponent(destino)}` : '';
    return NextResponse.redirect(url);
  };

  if (process.env.DEMO_MODE === 'true') {
    const logado = request.cookies.get(DEMO_COOKIE)?.value === '1';
    if (isPainel && !logado) return redirectTo('/login');
    return NextResponse.next();
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return NextResponse.next(); // o painel mostra a mensagem de configuração

  const { response, user, aal } = await updateSession(request, url, anonKey);
  if (isPainel && !user) return redirectTo('/login');

  // Destino depois do login/2FA: o caminho pedido no painel ou o ?next= (sempre validado).
  const destino = isPainel ? destinoSeguro(`${path}${request.nextUrl.search}`) : destinoSeguro(request.nextUrl.searchParams.get('next'));
  const decisao = decidirRotaMiddleware({ path, logado: Boolean(user), aal, destino });
  if (decisao) {
    const alvo = new URL(decisao.redirecionar, request.url);
    const url = request.nextUrl.clone();
    url.pathname = alvo.pathname;
    url.search = alvo.search;
    const redir = NextResponse.redirect(url);
    // Mantém os cookies da sessão renovada pelo updateSession.
    response.cookies.getAll().forEach((c) => redir.cookies.set(c));
    return redir;
  }
  return response;
}

export const config = {
  matcher: ['/painel/:path*', '/painel', '/login', '/login/2fa'],
};
