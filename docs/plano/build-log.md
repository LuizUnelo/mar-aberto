# Registro da construção

Projeto: `app/` (Next.js 15, MapLibre 5, Tailwind 4). Nome provisório "Mar Aberto": o nome e a marca de verdade saem no /replica-brand.

## 02/12/2026 · Fatia vertical

| tela | situação | o que falta | o que foi mais difícil que o esperado |
| --- | --- | --- | --- |
| S03 Mapa principal | feito | seletor de dias anteriores (o retrato tem um dia por camada) | a folha de estilo do MapLibre sobrescrevia o posicionamento e o mapa ficava com altura zero |
| S04 Painel de camadas | feito | — | — |
| S05 Ajuste de faixa | feito | — | histograma em escala log para a clorofila |
| S06 Detalhe do ponto | feito | — | inclui vento, ondas e pressão da hora escolhida e uma tabela de previsão no ponto (o Salty não tem) |
| S07 Lista de waypoints | feito | sincronizar com a conta | — |
| S09 Criar por coordenada | feito | — | o leitor de coordenadas aceita vírgula, ponto, N/S/L/O, graus, minutos e segundos |
| S12 GPX | parcial | exportar como arquivo (na prévia, o navegador bloqueia downloads; por isso é "Copiar GPX") | — |
| S15 Vento, ondas e pressão | feito | rótulos numéricos nas isóbaras (exigem fontes de mapa hospedadas) | — |
| S01, S02, S10, S11, S13, S14 | não feito | login, região RJ/BA, mapas salvos, uso sem sinal, configurações | S13 saiu do escopo (sem pagamento) |

## Dados

A prévia usa um **retrato real** capturado em 02/12/2026 pelo navegador do Luiz, já que este ambiente não acessa as fontes:

- **TSM:** MUR, 30/11, malha de 0,04°.
- **Clorofila:** Copernicus sem nuvem, 30/11, malha de 0,125°.
- **Correntes:** Copernicus, 02/12 às 12h UTC, malha de 0,2°.
- **Vento, pressão e ondas:** GFS e WW3, de 02/12 12h a 05/12 12h, de 3 em 3 h, malha de 0,5°.
- **Profundidade:** ETOPO1.
- **Linha de costa:** geo-maps, recortada para o ES.

Os arquivos ficam em `app/public/data/`. Cada um foi conferido com uma soma de verificação depois da cópia. Um arquivo veio corrompido na primeira vez e foi refeito em pedaços.

A camada de dados (`src/lib/data/types.ts`) define o contrato. Hoje existe a implementação `snapshot.ts`. A versão de produção vai ler os blocos gerados pelo worker com as mesmas assinaturas, sem mudar nenhuma tela.

## Maior que parecia

- **Atualização automática:** precisa do worker em Python e dos domínios liberados. Sem ele, o site mostra sempre o mesmo dia. É o próximo bloco de trabalho e o maior risco que ainda falta resolver.
- **Clorofila "falhando":** alguns pontos de água muito azul ficavam abaixo da faixa padrão e pareciam buracos. A faixa padrão foi ajustada para 0,03 a 1 mg/m³.

## Verificação

- Clique por clique em 390 px e 1.440 px: tocar ponto, salvar waypoint, trocar camada, isóbaras, linha do tempo, tema sol, criar waypoint com coordenada inválida e depois válida, nome de 70 caracteres.
- Sem erros de página nem no console. Os avisos de "GPU stall" vêm só do WebGL por software do teste.
- Capturas em `replica/clone-screens/`.
