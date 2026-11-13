/**
 * Página de estado da plaquinha, servida NA PRÓPRIA URL permanente (/r/CODIGO).
 *
 * Antes, o visitante era redirecionado para /indisponivel?motivo=aguardando: um
 * endereço sem o código, que dizia "ainda não ativada" para sempre. Quem tivesse
 * essa aba aberta (ou atualizasse a página) continuava vendo o aviso mesmo depois
 * de a plaquinha ser ativada, enquanto outro aparelho já era redirecionado.
 * Agora o endereço na barra é sempre /r/CODIGO: atualizar a página consulta o
 * banco de novo.
 *
 * HTML autossuficiente (sem JavaScript, sem folha de estilo externa): abre igual
 * em Safari, Chrome e nos navegadores internos de Instagram, WhatsApp etc.
 */
export type MotivoEstado = 'aguardando' | 'desativada' | 'nao-encontrada' | 'erro';

export const MENSAGENS_ESTADO: Record<MotivoEstado, { titulo: string; texto: string; http: number }> = {
  aguardando: {
    titulo: 'Plaquinha ainda não ativada',
    texto: 'Esta plaquinha existe, mas ainda não foi configurada pelo estabelecimento.',
    http: 200,
  },
  desativada: {
    titulo: 'Plaquinha desativada',
    texto: 'Esta plaquinha não está ativa no momento. Fale com o estabelecimento.',
    http: 200,
  },
  'nao-encontrada': {
    titulo: 'Plaquinha não encontrada',
    texto: 'Não encontramos nenhuma plaquinha com este código.',
    http: 404,
  },
  erro: {
    titulo: 'Não foi possível abrir agora',
    texto: 'Tivemos um problema temporário. Tente novamente em alguns instantes.',
    http: 503,
  },
};

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** `codigo` já normalizado (A-Z, 0-9, hífen) ou null quando o código da URL é inválido. */
export function paginaEstadoHtml(motivo: MotivoEstado, codigo: string | null): string {
  const m = MENSAGENS_ESTADO[motivo];
  const cod = codigo && /^[A-Z0-9-]{4,32}$/.test(codigo) ? codigo : null;
  const tentar =
    cod && motivo !== 'nao-encontrada'
      ? `<a class="b" href="/r/${esc(cod)}">Tentar novamente</a>`
      : '';
  const admin =
    cod && motivo === 'aguardando'
      ? `<p class="a">Você é o responsável por esta plaquinha? <a href="/painel/configurar?codigo=${esc(cod)}">Configurar agora</a></p>`
      : '';
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(m.titulo)}</title>
<style>
html,body{margin:0;height:100%;background:#09090b;color:#ededed;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{min-height:100%;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;text-align:center}
div{max-width:22rem}
h1{font-size:1.25rem;margin:0 0 .5rem;font-weight:600}
p{margin:0;font-size:.9rem;line-height:1.55;color:#a1a1aa}
.c{margin-top:1rem;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.8rem;color:#71717a}
.b{display:inline-block;margin-top:1.5rem;padding:.6rem 1.1rem;border-radius:.5rem;background:#22c55e;color:#052e16;font-weight:600;font-size:.9rem;text-decoration:none}
.a{margin-top:2rem;font-size:.78rem;color:#71717a}
.a a{color:#a1a1aa}
</style>
</head>
<body>
<main><div>
<h1>${esc(m.titulo)}</h1>
<p>${esc(m.texto)}</p>
${cod ? `<p class="c">Código ${esc(cod)}</p>` : ''}
${tentar}
${admin}
</div></main>
</body>
</html>`;
}
