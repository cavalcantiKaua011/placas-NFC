/**
 * Para onde ir depois do login. Só aceita caminhos internos do painel:
 * nunca uma URL externa (evita redirecionamento aberto).
 */
export function destinoSeguro(next: string | null | undefined): string {
  if (!next || !/^\/painel(\/[\w\-./]*)?(\?[\w\-=&%.]*)?$/.test(next) || next.includes('//') || next.includes('..')) return '/painel';
  return next;
}
