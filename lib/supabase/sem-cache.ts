/**
 * fetch que nunca usa o cache de dados do Next.js.
 *
 * O Next 14 guarda em cache chamadas fetch POST feitas dentro de rotas GET, mesmo com
 * `dynamic = 'force-dynamic'`. Como o supabase-js usa fetch, a resposta de
 * resolver_redirect ficava congelada: uma plaquinha lida enquanto "aguardando" continuava
 * "aguardando" depois de ativada, e a chave do cache varia por tipo de aparelho, então
 * funcionava num celular e não no outro (constatado em produção em 13/11/2026).
 * O estado da plaquinha tem de vir SEMPRE do banco, no momento do acesso.
 */
export const fetchSemCache: typeof fetch = (input, init) => fetch(input, { ...init, cache: 'no-store' });
