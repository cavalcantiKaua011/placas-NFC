# Placas NFC — gestão de plaquinhas NFC e QR Code

Painel para cadastrar plaquinhas **antes da venda**, vincular cada uma a um cliente, configurar o destino
(Google, Instagram, WhatsApp, cardápio ou outro link HTTPS) e acompanhar as leituras.

**Stack:** Next.js 14 (App Router) · TypeScript · Tailwind CSS · Supabase (Postgres + Auth) · Vercel

---

## 1. Como funciona

```
QR Code / chip NFC  ──►  https://SEU-DOMINIO/r/K7M2QX9P  ──►  destino configurado no painel
                         (nunca muda)                         (pode mudar a qualquer momento)
```

- Cada plaquinha tem um **código público aleatório** de 8 caracteres (ex.: `K7M2QX9P`), usado no QR e no NFC,
  e uma **etiqueta interna** sequencial (`NFC-0001`) que só aparece no painel.
- A rota pública `/r/CODIGO` consulta o banco, registra a leitura e redireciona. O destino **vem sempre do banco**,
  nunca da URL (não existe redirecionamento aberto). Só destinos `https://` são aceitos.
- Plaquinha aguardando configuração, desativada ou inexistente mostra uma página de estado **na própria URL**
  `/r/CODIGO` (200/404/503), sem redirecionar para outro endereço. Assim, quando a plaquinha é ativada, o mesmo
  aparelho que viu "não ativada" passa a ser redirecionado ao recarregar.
- Nenhuma resposta de `/r/` pode ficar em cache (`Cache-Control: private, no-store`, `CDN-Cache-Control: no-store`)
  e nenhuma grava cookie: o estado vem **só do banco**, igual em qualquer aparelho, navegador ou rede.
- QR Code e chip NFC de uma plaquinha usam **a mesma URL**. Um código nunca é reaproveitado, nem depois de excluído.
- A leitura grava só **data/hora e tipo de aparelho** (iPhone, Android, computador). O IP **não** é salvo; com
  `IP_HASH_SALT` definido, um hash diário do IP é usado apenas para não contar várias vezes a mesma leitura (30 s).
- Se o registro da leitura falhar, o redirecionamento acontece mesmo assim.

> **Importante sobre plaquinhas físicas:** o destino só pode ser trocado pelo painel se o QR Code / chip apontar
> para `/r/CODIGO` **no seu domínio**. Plaquinhas que apontam para o site de outro fornecedor não podem ser
> controladas por este sistema — seria necessário regravar o NFC e reimprimir o QR com o link novo.
> Defina o domínio definitivo (`NEXT_PUBLIC_SITE_URL`) **antes** de imprimir.

## 2. Estrutura

| Área | Rotas | Acesso |
|---|---|---|
| Site público | `/` | aberto, sem dados reais |
| Login | `/login` | aberto |
| Painel | `/painel` (visão geral), `/painel/plaquinhas`, `/painel/lotes`, `/painel/configurar`, `/painel/clientes`, `/painel/acessos`, `/painel/configuracoes` | **somente administrador** |
| Redirecionamento | `/r/[codigo]` | aberto, retorna só o redirecionamento |
| Estado | `/indisponivel` | aberto, mensagem genérica |

Autorização em três camadas: middleware (sessão) → servidor (`lib/auth.ts`, consulta `is_admin()` em toda página
e Server Action) → banco (RLS: só usuários na tabela `public.admins` leem ou gravam). Estar logado **não** basta.

```
app/
  page.tsx                  site público
  login/                    login do administrador (ou entrada da demonstração)
  painel/                   painel (layout, páginas e actions.ts com todas as operações)
  r/[codigo]/route.ts       redirecionamento público
lib/
  auth.ts                   sessão + autorização do administrador
  data/repo.ts              interface de dados do painel
  data/supabase-repo.ts     implementação real (Supabase)
  data/demo-repo.ts         implementação de demonstração (memória, dados fictícios)
  destino.ts, codigo.ts     validações (HTTPS, WhatsApp, Instagram, códigos)
  redirect.ts               lógica da rota /r/
  pagina-estado.ts          página "não ativada / desativada / não encontrada" servida em /r/CODIGO
  dispositivo.ts            detecção de iPhone/Android, câmera e Web NFC; mensagens de erro da câmera
  qr-leitura.ts             leitor de QR em JavaScript puro (jsQR), usado onde não há BarcodeDetector
  etapas.ts                 etapas de preparação (identidade, QR, NFC, preparada, vinculada, ativa)
  pptx/                     plano de artes, gerador, conferência do arquivo e exportação de lote
supabase/migrations/        SQL (001 = schema original, 002 = reestruturação, 003 = lotes e NFC; todas não destrutivas)
supabase/reversao/          reversão da 003 (mantém plaquinhas, clientes, destinos e acessos)
supabase/*.sql              cópia de segurança, checagem prévia e comparação usadas na publicação
docs/PUBLICACAO.md          roteiro de publicação em produção com preservação de dados
tests/                      testes (Vitest); tests/banco roda as migrações num Postgres real (PGlite)
```

## 3. Três ambientes

| | Desenvolvimento local | Demonstração online | Produção |
|---|---|---|---|
| Para quê | programar e testar no PC | mostrar/validar a interface | uso real |
| Dados | demo (memória) **ou** projeto Supabase de teste | fictícios em memória **ou** projeto Supabase só para demo | Supabase de produção |
| Login | botão "Entrar na demonstração" ou usuário de teste | botão "Entrar na demonstração" | e-mail e senha do administrador |
| Variáveis | `.env.local` | projeto Vercel separado | projeto Vercel principal |
| Pode alterar dados reais? | não (se não usar as chaves de produção) | **não** | sim |

**Nunca** use as chaves do Supabase de produção no `.env.local` nem no projeto de demonstração.

### Sobre o modo demonstração (`DEMO_MODE=true`)

- Não cria cliente do Supabase em nenhum momento; nenhuma chave é necessária.
- Mostra uma faixa amarela em todas as telas do painel e as mensagens de sucesso dizem "demonstração: nada foi
  gravado no banco real".
- Os dados ficam na memória do servidor: voltam ao exemplo quando o servidor reinicia. Na Vercel isso acontece com
  frequência e instâncias diferentes podem mostrar dados diferentes — é esperado. Para uma demonstração com dados
  persistentes, use um **segundo projeto Supabase** só para demo (mesmo código, `DEMO_MODE=false`, chaves próprias).
- Na demo, a rota `/r/CODIGO` não sai do site: mostra para onde a plaquinha levaria e registra a leitura.

## 4. Rodar no computador

Pré-requisito: [Node.js 20 LTS](https://nodejs.org) ou superior.

```bash
npm install
cp .env.example .env.local     # no Windows: copy .env.example .env.local
```

**Opção A — só a interface, sem banco:** no `.env.local`, deixe `DEMO_MODE=true`.

**Opção B — com Supabase de teste:** `DEMO_MODE=false` e preencha `NEXT_PUBLIC_SUPABASE_URL` /
`NEXT_PUBLIC_SUPABASE_ANON_KEY` de um projeto Supabase **de teste** (passos da seção 5).

```bash
npm run dev        # abre em http://localhost:3000
npm run build      # compila para produção (o mesmo que a Vercel executa)
npm start          # roda a versão compilada
npm run lint       # verificação de código
npm test           # testes unitários
```

## 5. Banco de dados (Supabase)

### Projeto novo
1. Crie o projeto em <https://supabase.com>.
2. SQL Editor → rode `supabase/migrations/001_schema_inicial.sql` e depois `002_reestruturacao.sql`.
3. Authentication → Users → **Add user** (e-mail e senha do administrador).
4. Autorize esse usuário:
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'seu-email@exemplo.com';
   ```
5. Authentication → Sign In / Providers → desative **Allow new users to sign up**.

### Projeto que já rodou a versão anterior
Rode **apenas** `002_reestruturacao.sql`. Ela é não destrutiva: não apaga tabelas nem dados.
O que muda e por quê está comentado no topo do arquivo. Resumo:

| Mudança | Motivo |
|---|---|
| `plaquinhas.codigo_publico` (aleatório, único, imutável) | o código sequencial `NFC-0001` era fácil de adivinhar |
| trigger `proteger_codigos` | impedir alterar códigos já impressos |
| destino só `https://` + tipo `cardapio` | segurança e requisito do produto (constraint `NOT VALID` não quebra dados antigos) |
| `clientes.observacoes` | observações operacionais |
| `acessos.ip_hash`, `acessos.dispositivo` | parar de gravar IP e user-agent completos |
| tabela `plaquinha_eventos` + triggers | histórico de alterações (criação, cliente, destino, status, venda) |
| `resolver_redirect()` substitui `registrar_acesso()` | falha no registro não bloqueia o redirecionamento; leituras repetidas não inflam a contagem |
| funções com `search_path = ''` e nomes qualificados; `SECURITY DEFINER` só onde necessário | recomendação de segurança do Postgres/Supabase |
| `anon` sem acesso direto a tabelas | antes só a RLS bloqueava; agora o GRANT também |
| views `vw_plaquinhas` (coluna nova) e `vw_acessos` | listagens e histórico |

As colunas antigas `acessos.ip`, `acessos.user_agent` e `plaquinhas.qr_code` continuam existindo, mas não são mais
preenchidas (o QR é gerado na hora a partir do domínio atual). Se quiser apagar o IP já gravado pela versão anterior:
`update public.acessos set ip = null, user_agent = null;` (opcional, irreversível).

### Migração 003 — lotes de produção e NFC (não destrutiva)
Siga **`docs/PUBLICACAO.md`**: cópia de segurança → checagem prévia → 003 → comparação → deploy. Ordem obrigatória:
**003 primeiro, deploy depois** (o site antigo funciona com o banco migrado; o site novo precisa da 003 para
ativar plaquinhas).

| Mudança | Motivo |
|---|---|
| tabelas `lotes` e `lote_exportacoes` | rastrear cada pedido da gráfica e cada arquivo gerado (histórico só de acréscimo) |
| `plaquinhas.lote_id`, `arte` | cada unidade física sabe de que lote e de que arte é; não mudam depois de criadas |
| `plaquinhas.nfc_gravado_em`, `nfc_metodo`, `nfc_verificado` | "NFC gravado" só com registro de quando, como e se foi conferido por leitura |
| tabela `codigos_emitidos` + triggers | um código nunca volta a ser emitido ou importado, nem depois de excluído |
| plaquinha de lote não pode ser excluída | proteger o que já foi para a gráfica (use "Desativar") |
| `criar_lote()` | lote inteiro numa transação, com chave de idempotência: repetir o pedido devolve o mesmo lote |
| `configurar_plaquinha()` | cliente + destino + ativação numa única transação (antes eram três gravações) |
| `vw_plaquinhas` (colunas novas no fim) e `vw_lotes` | listagens |

`resolver_redirect()` (rota pública) **não** é alterada. Plaquinhas existentes ficam sem lote, sem arte e com NFC
"pendente" até alguém registrar a gravação.

## 6. Variáveis de ambiente

| Variável | Obrigatória | Descrição |
|---|---|---|
| `DEMO_MODE` | não | `true` = demonstração em memória; padrão `false` |
| `NEXT_PUBLIC_SUPABASE_URL` | sim, fora da demo | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | sim, fora da demo | chave **anon/public** (é pública por natureza; a segurança vem da RLS) |
| `NEXT_PUBLIC_SITE_URL` | sim, em produção | domínio definitivo, sem `/` no fim. Vai dentro dos QR Codes |
| `IP_HASH_SALT` | recomendado | texto aleatório secreto (`openssl rand -hex 32`). **Não** use prefixo `NEXT_PUBLIC_` |

A chave `service_role` **não** é usada. Não a cadastre em lugar nenhum deste projeto.

## 7. Publicar na Vercel

### Produção
1. Importe o repositório do GitHub na Vercel.
2. Settings → Environment Variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
   `NEXT_PUBLIC_SITE_URL`, `IP_HASH_SALT` (e `DEMO_MODE=false` ou ausente).
3. Deploy. Só considere publicado se o log mostrar **"Compiled successfully"**.
4. Settings → Domains: conecte seu domínio e ajuste `NEXT_PUBLIC_SITE_URL` para ele → Redeploy.

### Demonstração (URL separada)
1. Na Vercel, **Add New → Project** e importe **o mesmo repositório** de novo, com outro nome (ex.: `placas-nfc-demo`).
2. Variáveis: apenas `DEMO_MODE=true` (sem chaves do Supabase).
3. Deploy → a URL `placas-nfc-demo.vercel.app` mostra o site e o botão "Entrar na demonstração".

## 8. Lotes de produção e arquivo de impressão

### Lote novo (pedido da gráfica)
**Lotes de produção → Novo lote.** Informe o total (ex.: 300) e quantas unidades de cada arte (ex.: 6 × 50, ou
100/80/60/60). O botão só libera quando a soma fecha com o total. Nada é criado automaticamente: lote só existe se
alguém criar no painel.

Regras que o sistema garante (banco + servidor + conferência do arquivo):
- **Uma unidade física = um código = um QR.** O mesmo código nunca aparece em duas artes nem duas vezes no arquivo.
- O lote é criado numa transação só, com chave de idempotência: clique duplo, rede lenta ou reenvio devolvem o
  **mesmo** lote, sem criar um segundo conjunto de códigos.
- Exportar de novo **reusa os mesmos códigos**. Falha na exportação não gera códigos novos.
- Antes de gerar, a tela mostra o resumo (total, por arte, páginas, formato). Depois de gerar, o arquivo é **reaberto e
  conferido** (códigos, URLs, imagens dos QR por hash, arte de cada unidade, tamanhos). Se algo não bate, o download é
  bloqueado.
- Cada exportação fica registrada no lote (nome do arquivo, SHA-256, unidades, páginas, layout, se estava aprovado).
- Também há **CSV dos códigos** do lote (para a gráfica e para gravar NFC em série).

### Reimpressão
Em **Minhas Plaquinhas**, marque plaquinhas existentes → "Reimprimir selecionadas". Plaquinha de lote mantém sua arte.
O sistema avisa que reimprimir cria uma segunda placa física com o mesmo código.

### Formato
| Item | Valor |
|---|---|
| Formato aprovado para fabricação | **10 × 10 cm** |
| Modelo carregado | **Arte HD 10 × 10 cm** (`assets/pptx/referencia-producao.pptx`, layout `v2-10cm`, desde 16/11/2026): cada arte é uma imagem de 1200 dpi com cantos arredondados de 6 mm, e as cantoneiras do QR são formas vetoriais. 8 por slide (4 × 2), 1,5 cm entre placas |
| QR Code | **3 × 3 cm de módulos** (sem margem dentro da imagem; a zona de silêncio é o branco da arte até as cantoneiras, 3 mm de cada lado). Conteúdo `NEXT_PUBLIC_SITE_URL/r/CODIGO_PUBLICO`, PNG ~1200 px preto puro, correção "M" |

Os arquivos saem como `APROVADO-10cm` quando a conferência está íntegra. O PPTX não tem sangria: para a gráfica que
pedir sangria (2 mm), os PDFs vetoriais com sangria e marcas de corte saem do gerador de artes em
`impressao/v2-HD-10x10/_gerador` (fora deste repositório).

**Trocar a arte de novo:** gere um PowerPoint com 6 grupos no slide 1 (nome do grupo `Arte <nome da arte>`, com a
imagem quadrada da arte e as 8 cantoneiras do QR), salve como `assets/pptx/referencia-producao.pptx`, rode
`python3 scripts/extrair-modelo-pptx.py` (requer `pip install lxml`), ajuste `MEDIDAS` e `LAYOUT` em
`lib/pptx/plano.ts` e rode `npm test`.

As artes vão como imagem: o arquivo não depende de fontes instaladas no computador da gráfica.

## 9. iPhone, Android e NFC

| | iPhone (Safari, Chrome iOS) | Android (Chrome) |
|---|---|---|
| Abrir a plaquinha (QR ou NFC) | sim, qualquer navegador | sim |
| Ler QR no painel | câmera ao vivo com leitor em JavaScript (jsQR) ou **"Ler de uma foto"** | leitor nativo (BarcodeDetector) ou jsQR |
| Gravar chip NFC pelo navegador | **não existe** (Safari não tem Web NFC) | sim, "Gravar chip agora" (Web NFC) + leitura de conferência |
| Gravar chip NFC no iPhone | app **NFC Tools** → Escrever → URL → colar o link; depois "Gravei pelo aplicativo e testei" | — |

- "NFC gravado" só é marcado com evidência: Web NFC grava **e lê de volta** (`verificado`); pelo app é confirmação
  manual (`app_externo`, não verificado); gravação em série pelo fornecedor (`fornecedor`, não verificado).
- Câmera precisa de HTTPS. Mensagens de erro dizem o que fazer (permissão em Ajustes do Site no iPhone, cadeado no
  Android, câmera em uso, sem câmera).
- App nativo com Core NFC (iPhone) fica como avaliação futura.

## 10. Checklist de validação manual

Roteiro de publicação e testes em produção: **`docs/PUBLICACAO.md`**. Resumo:

1. `/painel` sem login → `/login`; usuário fora de `admins` → "Acesso restrito".
2. Plaquinha **já vendida** (só leitura): abrir `/r/CODIGO` em janela anônima, em outro navegador e em outro celular →
   mesmo destino de antes; recarregar não muda nada.
3. Plaquinha de **teste** (nunca de cliente): configurar → ler QR no iPhone e no Android → abre o destino.
4. Gravar NFC: Android pelo botão; iPhone pelo NFC Tools → aproximar o chip → abre o destino.
5. Lote: criar um lote pequeno de teste → gerar arquivo → conferência íntegra → CSV com os mesmos códigos.
6. Destino `http://` ou `javascript:` → erro.

## 11. Testes

```bash
npm test     # 133 testes: rota pública, leitor de QR, lotes, PowerPoint, migrações SQL num Postgres real
```

Inclui o cenário de 300 unidades = 50 × 6 artes: 300 códigos distintos, 300 QR lidos de volta com jsQR, 50 por arte,
exportar de novo não cria nada, e a 003 não altera nenhuma plaquinha, cliente, destino ou acesso existente.
