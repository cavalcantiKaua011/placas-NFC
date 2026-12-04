/**
 * IP do visitante para o hash diário de leituras (nunca é gravado em claro).
 *
 * Na Vercel, `x-real-ip` é definido pela própria plataforma e não pode ser
 * forjado pelo visitante. O PRIMEIRO valor de `x-forwarded-for` vem do
 * cliente (dá para inventar e inflar a contagem); o ÚLTIMO é o que o proxy
 * de borda acrescentou, então só usamos esse, e apenas se faltar x-real-ip.
 */
export function ipDoVisitante(headers: { get(nome: string): string | null }): string | null {
  const real = headers.get('x-real-ip')?.trim();
  if (real) return real;
  const cadeia = headers.get('x-forwarded-for');
  if (!cadeia) return null;
  const partes = cadeia
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  return partes.at(-1) ?? null;
}
