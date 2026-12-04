import { describe, expect, it } from 'vitest';
import { ipDoVisitante } from '@/lib/ip';
import { hashIp } from '@/lib/redirect';

const h = (valores: Record<string, string>) => new Headers(valores);

describe('ipDoVisitante (B1: x-forwarded-for é forjável)', () => {
  it('usa x-real-ip quando existe (definido pela Vercel)', () => {
    expect(ipDoVisitante(h({ 'x-real-ip': '200.1.1.1', 'x-forwarded-for': '6.6.6.6, 200.1.1.1' }))).toBe('200.1.1.1');
  });

  it('ignora o primeiro valor de x-forwarded-for, que o visitante controla', () => {
    expect(ipDoVisitante(h({ 'x-forwarded-for': '6.6.6.6, 10.0.0.9, 200.1.1.1' }))).toBe('200.1.1.1');
  });

  it('x-forwarded-for com um só valor, espaços e vírgulas sobrando', () => {
    expect(ipDoVisitante(h({ 'x-forwarded-for': ' 200.1.1.1 ' }))).toBe('200.1.1.1');
    expect(ipDoVisitante(h({ 'x-forwarded-for': '200.1.1.1, ' }))).toBe('200.1.1.1');
  });

  it('sem cabeçalho nenhum → null (a leitura é contada sem hash)', () => {
    expect(ipDoVisitante(h({}))).toBeNull();
    expect(ipDoVisitante(h({ 'x-real-ip': '  ', 'x-forwarded-for': ' , ' }))).toBeNull();
  });

  it('forjar x-forwarded-for não muda o hash quando há x-real-ip', () => {
    const salt = 'sal-de-teste';
    const a = hashIp(ipDoVisitante(h({ 'x-real-ip': '200.1.1.1', 'x-forwarded-for': '1.1.1.1, 200.1.1.1' })), salt, '2026-12-04');
    const b = hashIp(ipDoVisitante(h({ 'x-real-ip': '200.1.1.1', 'x-forwarded-for': '2.2.2.2, 200.1.1.1' })), salt, '2026-12-04');
    expect(a).not.toBeNull();
    expect(a).toBe(b);
  });
});
