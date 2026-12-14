# Arquitetura: clone web do Salty Offshore (ES / RJ / BA)

Site em português que se instala na tela do celular (PWA). Núcleo: mapa de satélite com camadas, previsão de vento, ondas e pressão, e waypoints.

**Público e gratuito (decisão de 02/12):** sem pagamento e sem planos. Mapa e previsão abertos sem cadastro. Os waypoints ficam no aparelho; o login (opcional) só serve para guardá-los na nuvem e usar em mais de um aparelho.

## Stack

| camada | escolha | por quê |
| --- | --- | --- |
| site | Next.js (App Router) + TypeScript | uma base só para site, API e páginas de venda |
| estilo | Tailwind, com as cores e medidas que sairão do /replica-design | rápido e padronizado |
| mapa | MapLibre GL JS | aberto e gratuito, sem cobrança por visualização como no Mapbox |
| mapa base e profundidade | Protomaps (arquivo PMTiles) + GEBCO, guardados no R2 | abertos, sem mensalidade e baixáveis para uso offline |
| desenho das camadas | shader WebGL próprio dentro do MapLibre | o bloco guarda o **valor** (não a cor), então o celular troca faixa e paleta na hora, sem baixar nada de novo |
| app instalável e offline | Serwist (service worker) + Cache Storage | instala na tela inicial e guarda blocos para usar sem sinal |
| banco | Postgres no Supabase | gerenciado, com regras de acesso por usuário (RLS) |
| login (opcional) | Supabase Auth (e-mail com link e Google) | só para sincronizar waypoints; o resto do site não pede conta |
| e-mail | Resend | link de login |
| processamento dos dados | worker em Python (xarray, rio-tiles, toolbox do Copernicus) numa máquina Fly.io, agendado | baixa, recorta ES/RJ/BA e gera os blocos; Python é o padrão para dados oceânicos |
| arquivos | Cloudflare R2 | não cobra a saída de dados, que é o grosso do custo de um app de mapa |
| hospedagem | Vercel | deploy simples do Next.js |

Um banco, um site e um worker. Sem microsserviços.

### Fontes de dados (todas públicas, nenhuma é do Salty)

| camada | fonte | licença |
| --- | --- | --- |
| temperatura da superfície (TSM) | MUR SST (NASA JPL), via NOAA ERDDAP `jplMURSST41`; diária, sem nuvem, ~1 km. **Testado em 02/12/2026: respondeu 26,8 °C ao largo de Vitória, dado de 30/11 (atraso de ~2 dias)** | dados do governo dos EUA, abertos |
| TSM de uma passagem (mais nítida e mais recente, com nuvem) | VIIRS do NOAA-20 / NOAA-21, NOAA CoastWatch | aberta |
| clorofila do dia (com nuvem) | Sentinel-3A e 3B OLCI via NOAA ERDDAP `noaacwS3AOLCIchlaDaily` / `S3B`; ~4 km. **Testado: dado de 29/11 (atraso de ~3 dias), mas veio todo nublado no ponto testado** | Copernicus, aberta com crédito |
| clorofila padrão (sem buraco de nuvem) | Copernicus Marine `OCEANCOLOUR_GLO_BGC_L4_NRT_009_102`, conjunto `gapfree-multi-4km_P1D`; diário, ~4 km, sem nuvem. **Testado em 02/12: dado de 30/11 (atraso de ~2 dias); 0,08 mg/m³ ao largo (água azul) contra 0,19 a 0,35 mais perto da costa (borda de cor visível)** | gratuita com crédito |

**Corrigido após o teste:** o satélite S-NPP (VIIRS), previsto antes para a clorofila, **encerrou a missão em 02/11/2026**. Os produtos dele e o NOAA-20 "near real-time" do ERDDAP estavam com 15 dias ou mais de atraso. Não usar. A clorofila "do dia" vem do Sentinel-3, e a padrão vem do produto preenchido do Copernicus.

**Consequência para a interface:** a imagem "de hoje" quase nunca é de hoje. A TSM sem nuvem chega com ~2 dias e a clorofila com ~3. O seletor de data mostra a data real do dado. A imagem de uma passagem (mais recente, com nuvem) fica como opção ao lado da composta (mais antiga, sem buraco).
| correntes, altura do mar, temperatura em profundidade, camada de mistura, salinidade | Copernicus Marine `GLOBAL_ANALYSISFORECAST_PHY_001_024`; 1/12° (~9 km). Correntes e temperatura **de hora em hora, com previsão até ~10 dias**; altura do mar e camada de mistura diárias. **Testado em 02/12 ao largo de Vitória: corrente de 0,72 nó para 145° (Corrente do Brasil), temperatura 27,1 °C, altura do mar +0,19 m, camada de mistura 11 m** | gratuita, inclusive para uso comercial, **com crédito obrigatório** |
| oxigênio | Copernicus Marine, produto biogeoquímico global | idem |
| profundidade | GEBCO | aberta, com crédito |
| vento (10 m) e pressão ao nível do mar | NOAA GFS via ERDDAP do PacIOOS (`ncep_global`); 0,5°, de 3 em 3 h, previsão de ~7 dias. **Testado em 02/12: ao largo de Vitória, vento de 19,6 nós de 8° e 1012,8 hPa, com giro para S e pressão subindo até o dia 5 (passagem de frente)** | livre para usar e redistribuir |
| ondas (altura, período, direção; ondulação e mar de vento separados) | WaveWatch III via ERDDAP do PacIOOS (`ww3_global`); 0,5°, de hora em hora, ~7 dias. **Testado: 1,5 m hoje, ondulação de S com 2,1 m e 12,5 s no dia 5** | livre |
| rajadas | GFS completo, no NOMADS da NOAA (o ERDDAP testado não tem rajada) | domínio público |

Resolução de 0,5° (~55 km) é boa para o mar aberto e grosseira perto da costa. Se for preciso mais detalhe, a evolução é o ICON, o ECMWF aberto ou um modelo regional.

Conta gratuita no Copernicus Marine criada em 02/12/2026. A senha fica só como segredo do servidor (variável de ambiente), nunca no código. Para testes rápidos, o serviço de mapas WMTS do Copernicus (`wmts.marine.copernicus.eu`) devolve o valor de um ponto; o worker de produção usa o toolbox oficial (`copernicusmarine`) para baixar a grade.

Crédito no rodapé do mapa e na página "Sobre os dados": "Gerado com informações do Copernicus Marine Service da UE", além de NOAA, NASA e GEBCO.

## Esquema

Tabelas: 7. Acesso: Row Level Security do Supabase. O SQL completo está em `schema.sql`.

- `profiles`: unidades e formato de coordenada.
- `regions`: ES, RJ e BA com o retângulo de cada uma.
- `layers`: catálogo de camadas, com a unidade, a paleta e o crédito da fonte.
- `layer_images`: uma linha por camada, região e horário. É única, então o job pode rodar duas vezes sem duplicar.
- `waypoints`.
- `waypoint_conditions`: uma linha por waypoint por dia.
- `saved_maps`.

Regras duras no banco:
- unicidade de `(camada, região, horário)` e de `(waypoint, dia)`;
- limite anti-abuso de 2.000 waypoints por conta;
- só o servidor escreve `layer_images` e `waypoint_conditions`;
- camadas e imagens são públicas para leitura.

O pacote offline fica só no aparelho e não tem tabela.

Retângulo inicial (palpite, ajustar com você):
- BA: lat -8 a -18,3;
- ES: -18,3 a -21,3;
- RJ: -21,3 a -23,5;
- longitude da costa até -28, para pegar a cadeia Vitória-Trindade.

## API

| método e rota | faz | quem | entrada | saída | fluxo |
| --- | --- | --- | --- | --- | --- |
| GET /api/regions | lista as regiões | todos | — | regiões | F01 |
| GET /api/layers | catálogo de camadas | todos | — | camadas | F01 |
| GET /api/images?region&layer&from&to | datas disponíveis | todos | região, camada, período | lista de imagens | F01 |
| GET /api/tiles/:imageId/:z/:x/:y | bloco no R2, com cache de CDN | todos | — | bloco PNG com o valor | F01, F03 |
| GET /api/grid/:imageId | grade bruta, para consultar o ponto offline | todos | — | arquivo pequeno | F01, F03 |
| ação createWaypoint | cria waypoint e já grava a condição do dia | dono | nome, lat, lon, ícone | waypoint | F01 |
| ação updateWaypoint / deleteWaypoint | edita ou apaga | dono | id, campos | ok | F02 |
| GET /api/waypoints | lista | dono | busca | waypoints | F02 |
| GET /api/waypoints/:id/conditions?days=30 | histórico | dono | dias | série por dia | F02 |
| GET /api/waypoints.gpx | exporta | dono | — | arquivo GPX | F04 |
| POST /api/waypoints/import | importa GPX (até 2.000 pontos) | dono | arquivo | quantos foram criados | F04 |
| ação saveMap / deleteMap | mapas salvos | dono | camadas, faixas | mapa | F06 |
| GET /api/offline/manifest?region&date | lista de blocos a baixar | todos | região, data, zoom máx. | lista de URLs + tamanho | F03 |
| ação updateProfile | unidades e formato | dono | campos | perfil | — |
| POST /api/account/delete | apaga a conta (LGPD) | dono | confirmação | ok | — |

**Webhooks:** nenhum.


**Jobs:**

| job | quando | o que faz |
| --- | --- | --- |
| ingest-sst | a cada 3 h | busca TSM nova; recorta; gera blocos e grade; grava `layer_images` |
| ingest-chl | a cada 3 h | o mesmo para clorofila |
| ingest-copernicus | 1x/dia, 6h de Brasília | correntes, altura do mar, salinidade, camada de mistura, oxigênio |
| ingest-weather | a cada 6 h, depois de cada rodada do GFS | vento, pressão e ondas dos próximos 7 dias, hora a hora; gera blocos por hora para a linha do tempo e uma série por ponto para a tabela do waypoint |
| sample-waypoints | 1x/dia, depois dos ingests | lê a grade do dia em cada waypoint e grava `waypoint_conditions` |
| cleanup | 1x/semana | apaga imagens com mais de 60 dias do R2 (o histórico de pontos fica no banco) |

Só APIs públicas e oficiais (ERDDAP, Copernicus, NOAA), com a sua própria conta no Copernicus. Nada dos servidores do Salty.

## As partes que mordem

- **Horário:** o satélite marca em UTC e o pescador pensa em "hoje" no horário de Brasília. Gravar em UTC e mostrar no fuso `America/Sao_Paulo`. `waypoint_conditions.day` usa o dia local.
- **Nuvem:** a passagem de satélite com nuvem tem buracos. Mostrar a cobertura de nuvem e oferecer a TSM sem nuvem (MUR) como padrão.
- **Job rodando duas vezes:** a unicidade em `layer_images` e `waypoint_conditions` faz o reprocessamento substituir em vez de duplicar.
- **Custo com o site aberto:** sem login, qualquer um baixa blocos. CDN da Cloudflare na frente do R2 (saída gratuita), limite de requisições por IP nas rotas de API, e o processamento roda uma vez por ciclo, não por usuário. O custo cresce com o armazenamento, não com o número de visitas.
- **Waypoints sem login:** ficam no IndexedDB do aparelho. Ao entrar, sobem para a conta; se o mesmo ponto já existir na nuvem, mantém os dois e avisa.
- **Uso sem sinal no navegador:** o espaço é limitado e o iPhone pode apagar o cache de site que fica semanas sem uso. Pedir `navigator.storage.persist()`, mostrar o tamanho antes de baixar e avisar a data do dado baixado.
- **GPS no navegador:** só funciona com a tela aberta. Por isso gravar trajeto ficou como "desejável", e não no núcleo.
- **Desempenho no celular:** limitar a dois níveis de camada mais as setas de corrente e testar num Android simples.
- **Limite de uso das fontes:** o ERDDAP e o Copernicus são serviços públicos. Baixar uma vez por ciclo, só o recorte da região, e nunca a partir do celular do usuário.
- **Crédito das fontes:** obrigatório pela licença do Copernicus. Faz parte da interface, não é opcional.
- **Coordenadas:** aceitar graus decimais, graus e minutos, e graus, minutos e segundos, com vírgula ou ponto. É fonte clássica de waypoint no lugar errado.
- **LGPD:** apagar a conta remove waypoints, mapas e perfil (cascade). Sem login não há dado pessoal no servidor.
- **Aviso de navegação:** o app é ferramenta de planejamento, não substitui carta náutica. Isso vai no rodapé e nos termos de uso.

## Ordem de construção

1. **Fatia vertical (feia e completa):**
   - telas S01, S03 e S06;
   - tabelas `profiles`, `regions`, `layers` e `layer_images`;
   - job ingest-sst só para o ES;
   - rotas `/api/layers`, `/api/images` e `/api/tiles`.
   - Resultado: entrar, ver a TSM de hoje no ES e tocar num ponto para ler a temperatura. Isso prova o fluxo de dados e o desenho no navegador, que são as duas partes mais arriscadas.
2. **Obrigatórios:**
   - mapa: S04 e S05 (sobrepor e ajustar faixa), ingest-chl e ingest-copernicus (correntes), RJ e BA, GPS;
   - waypoints: S07, S08 e S09, `waypoints`, `waypoint_conditions`, sample-waypoints;
   - região: S02;
   - clima: vento, ondas e pressão com a linha do tempo por hora (S15), mais a tabela de previsão no ponto e no waypoint. Promovido a obrigatório a pedido do Luiz.
3. **Importantes:**
   - gráfico de histórico no S08;
   - quebras de temperatura e borda de cor (algoritmo próprio no worker);
   - altura do mar;
   - mapas salvos (S10);
   - offline (S11);
   - GPX (S12);
   - instalação como app;
   - unidades (S14);
   - rajadas e ondulação separada do mar de vento.
4. **Desejáveis:** alertas, animação, camadas de modelo, equipe, distância e rumo, gravação de trajeto.
5. **Correções do /replica-entrepreneur:** entram aqui depois que ele rodar.
