import { beforeAll, describe, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { ADMIN, INTRUSO, como, integridade, lerSql, migrar, novoBanco } from './pg';

const SEIS_ARTES = ['google_azul', 'google_preto', 'instagram_colorido', 'instagram_preto', 'whatsapp_verde', 'whatsapp_preto'];
const dist = (qtd: number, artes = SEIS_ARTES) => JSON.stringify(artes.map((arte) => ({ arte, quantidade: qtd })));

let db: PGlite;
let antes: Awaited<ReturnType<typeof integridade>>;

const criarLote = (qtd: number, d: string, chave: string, base = 'https://plaquinhas.exemplo.com.br') =>
  como(db, 'authenticated', ADMIN, async () =>
    (await db.query<{ id: string }>('select public.criar_lote($1, $2::jsonb, $3, $4) as id', [qtd, d, chave, base])).rows[0].id,
  );

beforeAll(async () => {
  db = await novoBanco();
  await migrar(db, 'migrations/001_schema_inicial.sql', 'migrations/002_reestruturacao.sql');
  await db.exec(`insert into public.admins (user_id) values ('${ADMIN}');`);

  // Retrato da produção antes da 003: 145 códigos impressos, alguns clientes e plaquinhas ativas.
  await como(db, 'authenticated', ADMIN, async () => {
    await db.exec(`
      insert into public.plaquinhas (status) select 'aguardando' from generate_series(1, 145);
      update public.plaquinhas set url_permanente = 'https://plaquinhas.exemplo.com.br/r/' || codigo_publico;
      insert into public.clientes (nome_empresa, whatsapp) values ('Padaria Teste', '5511999990001'), ('Barbearia Teste', '5511999990002');
    `);
    await db.exec(`
      with alvo as (select id, row_number() over (order by codigo) n from public.plaquinhas order by codigo limit 5)
      insert into public.configuracoes (plaque_id, destino_tipo, destino_valor, destino_url)
      select id, 'site', 'https://destino' || n || '.exemplo.com.br', 'https://destino' || n || '.exemplo.com.br' from alvo;
      update public.plaquinhas p set status = 'ativa', cliente_id = (select id from public.clientes order by nome_empresa limit 1)
       where p.id in (select plaque_id from public.configuracoes);
      update public.plaquinhas set status = 'desativada'
       where id = (select plaque_id from public.configuracoes order by destino_url desc limit 1);
    `);
  });
  // Leituras reais pela função pública, como visitante anônimo.
  const ativos = (await db.query<{ c: string }>(`select codigo_publico c from public.plaquinhas where status = 'ativa'`)).rows;
  await como(db, 'anon', null, async () => {
    for (const { c } of ativos) await db.query('select * from public.resolver_redirect($1, $2, $3)', [c, 'hash-' + c, 'ios']);
  });

  antes = await integridade(db);
  await migrar(db, 'migrations/003_lotes_nfc.sql');
}, 120_000);

describe('migração 003: preservação dos registros existentes', () => {
  it('o retrato de antes tem os 145 códigos, 2 clientes, 5 destinos e 4 leituras', () => {
    const v = (item: string) => antes.find((r) => r.item === item)!.valor;
    expect(v('plaquinhas')).toBe('145');
    expect(v('clientes')).toBe('2');
    expect(v('destinos configurados')).toBe('5');
    expect(v('plaquinhas ativas')).toBe('4');
    expect(v('plaquinhas desativadas')).toBe('1');
    expect(v('acessos')).toBe('4');
  });

  it('contagens e impressões digitais ficam idênticas depois da 003', async () => {
    expect(await integridade(db)).toEqual(antes);
  });

  it('nenhum problema de integridade', async () => {
    for (const r of (await integridade(db)).filter((x) => x.tipo === 'problema')) expect(r.valor, r.item).toBe('0');
  });

  it('rodar a 003 de novo não quebra nem altera nada (idempotente)', async () => {
    await migrar(db, 'migrations/003_lotes_nfc.sql');
    expect(await integridade(db)).toEqual(antes);
  });

  it('plaquinhas antigas ficam sem lote e com NFC pendente; todos os códigos entram em codigos_emitidos', async () => {
    const r = (await db.query<{ sem_lote: number; pendentes: number; emitidos: number }>(`
      select (select count(*)::int from public.plaquinhas where lote_id is null) sem_lote,
             (select count(*)::int from public.plaquinhas where nfc_gravado_em is null and not nfc_verificado) pendentes,
             (select count(*)::int from public.codigos_emitidos) emitidos`)).rows[0];
    expect(r).toEqual({ sem_lote: 145, pendentes: 145, emitidos: 145 });
  });

  it('plaquinha antiga ativa continua redirecionando para o mesmo destino, para qualquer visitante anônimo', async () => {
    const alvo = (await db.query<{ c: string; u: string }>(`
      select p.codigo_publico c, cfg.destino_url u from public.plaquinhas p
        join public.configuracoes cfg on cfg.plaque_id = p.id where p.status = 'ativa' limit 1`)).rows[0];
    // dois "aparelhos" diferentes (hash e dispositivo distintos), sem sessão nenhuma
    for (const [hash, disp] of [['aparelho-a', 'ios'], ['aparelho-b', 'android'], [null, 'desktop']] as const) {
      const r = await como(db, 'anon', null, async () =>
        (await db.query<{ status: string; destino_url: string }>('select * from public.resolver_redirect($1, $2, $3)', [alvo.c, hash, disp])).rows[0]);
      expect(r).toEqual({ status: 'ativa', destino_url: alvo.u });
    }
  });
});

describe('criar_lote: 300 unidades, 50 de cada uma das 6 artes', () => {
  let lote: string;

  it('cria exatamente 300 unidades, 50 por arte', async () => {
    lote = await criarLote(300, dist(50), 'pedido-300-a');
    const porArte = (await db.query<{ arte: string; n: number }>(
      'select arte, count(*)::int n from public.plaquinhas where lote_id = $1 group by arte order by arte', [lote])).rows;
    expect(porArte).toEqual([...SEIS_ARTES].sort().map((arte) => ({ arte, n: 50 })));
  });

  it('300 identificadores, 300 URLs e 300 etiquetas distintos; cada URL termina no próprio código', async () => {
    const r = (await db.query<{ n: number; cod: number; url: number; etq: number; coerentes: number }>(`
      select count(*)::int n, count(distinct codigo_publico)::int cod, count(distinct url_permanente)::int url,
             count(distinct codigo)::int etq,
             count(*) filter (where url_permanente = 'https://plaquinhas.exemplo.com.br/r/' || codigo_publico)::int coerentes
        from public.plaquinhas where lote_id = $1`, [lote])).rows[0];
    expect(r).toEqual({ n: 300, cod: 300, url: 300, etq: 300, coerentes: 300 });
  });

  it('nenhum código novo colide com os 145 existentes', async () => {
    const r = (await db.query<{ total: number; distintos: number }>(
      'select count(*)::int total, count(distinct codigo_publico)::int distintos from public.plaquinhas')).rows[0];
    expect(r).toEqual({ total: 445, distintos: 445 });
  });

  it('unidades nascem aguardando, sem cliente e com NFC pendente (cadastro não é gravação)', async () => {
    const r = (await db.query<{ n: number }>(`
      select count(*)::int n from public.plaquinhas
       where lote_id = $1 and status = 'aguardando' and cliente_id is null and nfc_gravado_em is null`, [lote])).rows[0];
    expect(r.n).toBe(300);
  });

  it('repetir o mesmo pedido (mesma chave) devolve o mesmo lote e não emite códigos novos', async () => {
    expect(await criarLote(300, dist(50), 'pedido-300-a')).toBe(lote);
    expect(await criarLote(300, dist(50), 'pedido-300-a')).toBe(lote);
    const r = (await db.query<{ lotes: number; total: number }>(
      'select (select count(*)::int from public.lotes) lotes, (select count(*)::int from public.plaquinhas) total')).rows[0];
    expect(r).toEqual({ lotes: 1, total: 445 });
  });

  it('vw_lotes confere: 300 unidades, 300 códigos distintos', async () => {
    const r = await como(db, 'authenticated', ADMIN, async () =>
      (await db.query<{ codigo: string; unidades: number; codigos_distintos: number }>(
        'select codigo, unidades::int, codigos_distintos::int from public.vw_lotes where id = $1', [lote])).rows[0]);
    expect(r).toEqual({ codigo: 'LOTE-0001', unidades: 300, codigos_distintos: 300 });
  });

  it('distribuição livre (100/80/60/60) também fecha em 300', async () => {
    const d = JSON.stringify([
      { arte: 'google_azul', quantidade: 100 }, { arte: 'google_preto', quantidade: 80 },
      { arte: 'instagram_colorido', quantidade: 60 }, { arte: 'whatsapp_verde', quantidade: 60 },
    ]);
    const outro = await criarLote(300, d, 'pedido-300-b');
    const porArte = (await db.query<{ arte: string; n: number }>(
      'select arte, count(*)::int n from public.plaquinhas where lote_id = $1 group by arte order by n desc, arte', [outro])).rows;
    expect(porArte.map((x) => x.n)).toEqual([100, 80, 60, 60]);
    const total = (await db.query<{ t: number; d: number }>(
      'select count(*)::int t, count(distinct codigo_publico)::int d from public.plaquinhas')).rows[0];
    expect(total).toEqual({ t: 745, d: 745 });
  });
});

describe('criar_lote: falhas não deixam lixo', () => {
  const contar = async () =>
    (await db.query<{ l: number; p: number }>(
      'select (select count(*)::int from public.lotes) l, (select count(*)::int from public.plaquinhas) p')).rows[0];

  it.each([
    ['soma diferente do total', 300, dist(49), /soma das artes/],
    ['quantidade zero', 0, '[]', /Quantidade/],
    ['acima do limite', 1001, JSON.stringify([{ arte: 'google_azul', quantidade: 1001 }]), /Quantidade/],
    ['arte repetida', 4, JSON.stringify([{ arte: 'google_azul', quantidade: 2 }, { arte: 'google_azul', quantidade: 2 }]), /mais de uma vez/],
    ['arte com nome inválido', 2, JSON.stringify([{ arte: 'Arte A!', quantidade: 2 }]), /inválida/],
    ['quantidade negativa', 2, JSON.stringify([{ arte: 'google_azul', quantidade: -2 }]), /inválida/],
  ])('%s → erro e nada gravado', async (_nome, qtd, d, erro) => {
    const antesDisso = await contar();
    await expect(criarLote(qtd, d, `falha-${_nome}`)).rejects.toThrow(erro);
    expect(await contar()).toEqual(antesDisso);
  });

  it('domínio inválido → erro e nada gravado', async () => {
    const antesDisso = await contar();
    await expect(criarLote(6, dist(1), 'falha-dominio', 'javascript:alert(1)')).rejects.toThrow(/Domínio/);
    expect(await contar()).toEqual(antesDisso);
  });

  it('falha no meio da criação desfaz o lote inteiro (transação)', async () => {
    const antesDisso = await contar();
    // Faz a 3ª unidade falhar por um motivo que não é colisão de código.
    await db.exec(`
      create function public.teste_falha() returns trigger language plpgsql as $$
      begin
        if (select count(*) from public.plaquinhas where lote_id = new.lote_id) >= 2 then
          raise exception 'falha simulada';
        end if;
        return new;
      end $$;
      create trigger trg_teste_falha before insert on public.plaquinhas for each row execute function public.teste_falha();`);
    try {
      await expect(criarLote(6, dist(1), 'falha-no-meio')).rejects.toThrow(/falha simulada/);
    } finally {
      await db.exec('drop trigger trg_teste_falha on public.plaquinhas; drop function public.teste_falha();');
    }
    expect(await contar()).toEqual(antesDisso);
    // E a mesma chave pode ser usada de novo com sucesso, sem duplicar.
    const id = await criarLote(6, dist(1), 'falha-no-meio');
    expect(await criarLote(6, dist(1), 'falha-no-meio')).toBe(id);
    expect((await contar()).p).toBe(antesDisso.p + 6);
  });

  it('colisão de código é resolvida sorteando outro, sem repetir', async () => {
    // Força o gerador a devolver um código já emitido nas 3 primeiras chamadas.
    const existente = (await db.query<{ c: string }>('select codigo_publico c from public.plaquinhas limit 1')).rows[0].c;
    await db.exec(`
      create sequence public.teste_chamadas;
      alter function public.gerar_codigo_publico() rename to gerar_codigo_publico_real;
      create function public.gerar_codigo_publico() returns text language plpgsql as $$
      begin
        if nextval('public.teste_chamadas') <= 3 then return '${existente}'; end if;
        return public.gerar_codigo_publico_real();
      end $$;
      grant usage on sequence public.teste_chamadas to authenticated;
      grant execute on function public.gerar_codigo_publico_real() to authenticated;`);
    try {
      const id = await criarLote(2, JSON.stringify([{ arte: 'google_azul', quantidade: 2 }]), 'colisao-forcada');
      const cods = (await db.query<{ c: string }>('select codigo_publico c from public.plaquinhas where lote_id = $1', [id])).rows.map((r) => r.c);
      expect(cods).toHaveLength(2);
      expect(cods).not.toContain(existente);
      expect(new Set(cods).size).toBe(2);
    } finally {
      await db.exec(`
        drop function public.gerar_codigo_publico();
        alter function public.gerar_codigo_publico_real() rename to gerar_codigo_publico;
        drop sequence public.teste_chamadas;`);
    }
    const r = (await db.query<{ t: number; d: number }>(
      'select count(*)::int t, count(distinct codigo_publico)::int d from public.plaquinhas')).rows[0];
    expect(r.t).toBe(r.d);
  });
});

describe('códigos nunca são reaproveitados', () => {
  it('código de plaquinha excluída não pode ser emitido nem importado de novo', async () => {
    const alvo = (await db.query<{ id: string; c: string }>(
      `select id, codigo_publico c from public.plaquinhas where lote_id is null and status = 'aguardando' limit 1`)).rows[0];
    await como(db, 'authenticated', ADMIN, async () => {
      await db.query('delete from public.plaquinhas where id = $1', [alvo.id]);
      await expect(db.query(`insert into public.plaquinhas (codigo_publico, status) values ($1, 'aguardando')`, [alvo.c]))
        .rejects.toThrow(/já foi emitido/);
    });
  });

  it('plaquinha de lote não pode ser excluída, nem trocar de lote ou de arte', async () => {
    const alvo = (await db.query<{ id: string }>('select id from public.plaquinhas where lote_id is not null limit 1')).rows[0];
    await como(db, 'authenticated', ADMIN, async () => {
      await expect(db.query('delete from public.plaquinhas where id = $1', [alvo.id])).rejects.toThrow(/não pode ser excluída/);
      await expect(db.query(`update public.plaquinhas set arte = 'outra' where id = $1`, [alvo.id])).rejects.toThrow(/não podem ser alterados/);
      await expect(db.query(`update public.plaquinhas set codigo_publico = 'TROCADO1' where id = $1`, [alvo.id])).rejects.toThrow(/não pode ser alterado/);
    });
  });
});

describe('ativação controlada só pelo banco', () => {
  it('configurar_plaquinha: cliente novo + destino + ativa, e qualquer visitante é redirecionado', async () => {
    const alvo = (await db.query<{ id: string; c: string }>(
      `select id, codigo_publico c from public.plaquinhas where lote_id is not null and status = 'aguardando' limit 1`)).rows[0];
    const consultar = (hash: string | null) =>
      como(db, 'anon', null, async () =>
        (await db.query<{ status: string; destino_url: string | null }>('select * from public.resolver_redirect($1, $2, $3)', [alvo.c, hash, 'ios'])).rows[0]);

    expect(await consultar('aparelho-b')).toEqual({ status: 'aguardando', destino_url: null });

    await como(db, 'authenticated', ADMIN, () =>
      db.query('select public.configurar_plaquinha($1, null, $2::jsonb, $3, $4, $5)', [
        alvo.id, JSON.stringify({ nome_empresa: 'Café Novo', whatsapp: '5511988887777' }),
        'instagram', '@cafenovo', 'https://instagram.com/cafenovo',
      ]));

    // O aparelho que viu "aguardando" antes e um aparelho que nunca acessou recebem o mesmo destino.
    for (const hash of ['aparelho-b', 'aparelho-c', null]) {
      expect(await consultar(hash)).toEqual({ status: 'ativa', destino_url: 'https://instagram.com/cafenovo' });
    }

    await como(db, 'authenticated', ADMIN, () => db.query(`update public.plaquinhas set status = 'desativada' where id = $1`, [alvo.id]));
    expect(await consultar('aparelho-a')).toEqual({ status: 'desativada', destino_url: null });
    await como(db, 'authenticated', ADMIN, () => db.query(`update public.plaquinhas set status = 'ativa' where id = $1`, [alvo.id]));
    expect((await consultar('aparelho-d')).destino_url).toBe('https://instagram.com/cafenovo');
  });

  it('configurar_plaquinha é tudo ou nada: destino inválido não cria cliente nem vincula', async () => {
    const alvo = (await db.query<{ id: string }>(
      `select id from public.plaquinhas where lote_id is not null and status = 'aguardando' limit 1`)).rows[0];
    const clientesAntes = (await db.query<{ n: number }>('select count(*)::int n from public.clientes')).rows[0].n;
    await expect(como(db, 'authenticated', ADMIN, () =>
      db.query('select public.configurar_plaquinha($1, null, $2::jsonb, $3, $4, $5)', [
        alvo.id, JSON.stringify({ nome_empresa: 'Cliente Fantasma' }), 'site', 'http://inseguro.com', 'http://inseguro.com',
      ]))).rejects.toThrow();
    const r = (await db.query<{ clientes: number; status: string; cliente_id: string | null }>(`
      select (select count(*)::int from public.clientes) clientes, status, cliente_id from public.plaquinhas where id = $1`, [alvo.id])).rows[0];
    expect(r).toEqual({ clientes: clientesAntes, status: 'aguardando', cliente_id: null });
  });

  it('gravação NFC: pendente → gravada com método; estados incoerentes são recusados', async () => {
    const alvo = (await db.query<{ id: string }>('select id from public.plaquinhas where lote_id is not null limit 1')).rows[0];
    await como(db, 'authenticated', ADMIN, async () => {
      await expect(db.query('update public.plaquinhas set nfc_verificado = true where id = $1', [alvo.id])).rejects.toThrow();
      await expect(db.query('update public.plaquinhas set nfc_gravado_em = now() where id = $1', [alvo.id])).rejects.toThrow();
      await expect(db.query(`update public.plaquinhas set nfc_gravado_em = now(), nfc_metodo = 'telepatia' where id = $1`, [alvo.id])).rejects.toThrow();
      await db.query(`update public.plaquinhas set nfc_gravado_em = now(), nfc_metodo = 'web_nfc', nfc_verificado = true where id = $1`, [alvo.id]);
    });
    const ev = (await db.query<{ descricao: string }>(`select descricao from public.plaquinha_eventos where plaque_id = $1 and tipo = 'nfc'`, [alvo.id])).rows;
    expect(ev).toEqual([{ descricao: 'NFC gravado (pelo navegador, conferido por leitura)' }]);
  });
});

describe('permissões e segurança', () => {
  it('visitante anônimo não lê tabelas nem cria lote; só executa resolver_redirect', async () => {
    await como(db, 'anon', null, async () => {
      for (const t of ['plaquinhas', 'clientes', 'lotes', 'lote_exportacoes', 'codigos_emitidos', 'vw_plaquinhas', 'vw_lotes']) {
        await expect(db.query(`select * from public.${t} limit 1`), t).rejects.toThrow(/permission denied/);
      }
      await expect(db.query(`select public.criar_lote(1, '[{"arte":"a","quantidade":1}]'::jsonb, 'anon-tenta-1', 'https://x.com')`)).rejects.toThrow(/permission denied/);
      await expect(db.query(`select public.configurar_plaquinha(gen_random_uuid(), null, '{}'::jsonb, 'site', 'x', 'https://x.com')`)).rejects.toThrow(/permission denied/);
      expect((await db.query(`select * from public.resolver_redirect('ZZZZ9999')`)).rows).toEqual([]);
    });
  });

  it('usuário logado que não é administrador não vê nem cria nada', async () => {
    await como(db, 'authenticated', INTRUSO, async () => {
      expect((await db.query('select * from public.lotes')).rows).toEqual([]);
      expect((await db.query('select * from public.vw_plaquinhas')).rows).toEqual([]);
      expect((await db.query('select * from public.codigos_emitidos')).rows).toEqual([]);
      await expect(db.query(`select public.criar_lote(1, '[{"arte":"a","quantidade":1}]'::jsonb, 'intruso-tenta', 'https://x.com')`)).rejects.toThrow(/Sem permissão/);
      await expect(db.query(`insert into public.plaquinhas (status) values ('aguardando')`)).rejects.toThrow(/row-level security/);
    });
  });

  it('histórico de exportações é só de acréscimo', async () => {
    const lote = (await db.query<{ id: string }>('select id from public.lotes limit 1')).rows[0].id;
    await como(db, 'authenticated', ADMIN, async () => {
      await db.query(`insert into public.lote_exportacoes (lote_id, arquivo_nome, sha256, unidades, paginas, layout, cartao_cm, aprovado)
                      values ($1, 'a.pptx', 'abc', 300, 42, 'v1', 12, false)`, [lote]);
      await expect(db.query('delete from public.lote_exportacoes')).rejects.toThrow(/permission denied/);
      await expect(db.query('delete from public.lotes where id = $1', [lote])).rejects.toThrow(/permission denied/);
    });
  });
});

describe('reversão da 003', () => {
  it('remove as estruturas novas e preserva plaquinhas, clientes, destinos e acessos', async () => {
    const antesRev = (await integridade(db)).filter((r) => r.tipo !== 'problema');
    await db.exec(lerSql('reversao/003_reversao.sql'));
    expect((await integridade(db)).filter((r) => r.tipo !== 'problema')).toEqual(antesRev);
    const sobras = (await db.query<{ n: number }>(`
      select count(*)::int n from information_schema.tables
       where table_schema = 'public' and table_name in ('lotes', 'lote_exportacoes', 'codigos_emitidos', 'vw_lotes')`)).rows[0].n;
    expect(sobras).toBe(0);
    // e a 003 pode ser aplicada de novo depois
    await migrar(db, 'migrations/003_lotes_nfc.sql');
    expect((await integridade(db)).filter((r) => r.tipo !== 'problema')).toEqual(antesRev);
  });
});
