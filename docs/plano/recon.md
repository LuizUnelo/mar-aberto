# Mapa de reconhecimento: Salty Offshore (versão web)

Escopo: mapa de satélite com camadas (temperatura, clorofila, correntes) + waypoints com as condições da água. Só a costa do ES, RJ e BA.
Plataforma: site em português que se instala na tela do celular (PWA). Não é app de loja.
Para: pescadores de oceano da costa ES/RJ/BA. Site público e gratuito, sem pagamento (decisão de 02/12).
Data: 2026-12-02

## Fontes

| # | fonte | URL | observações |
| --- | --- | --- | --- |
| 1 | página da App Store | https://apps.apple.com/us/app/salty-offshore/id6741581379 | lista de recursos, preços, histórico de versões |
| 2 | site oficial | https://saltyoffshore.com | plataformas: iPhone, Android e web (/app); planos Basic, Pro e Elite |
| 3 | guias de camadas | https://saltyoffshore.com/dataset-guides | 13 camadas; dados de NOAA, NASA e Copernicus; atualiza a cada ~3 h |
| 4 | página da região Brasil | https://saltyoffshore.com/regions/brazil | já cobre Abrolhos e o Banco Royal Charlotte, em inglês e em °F |
| 5 | comparação de planos | https://saltyoffshore.com/buy/compare | a página pública não detalha o que cada plano libera |
| 6 | concorrentes (SatFish, RipCharts, FishTrack, BigBlue) | App Store | mostram o que é padrão na categoria: faixa de cor ajustável, distância e rumo, uso offline |

Ainda faltam: o site /app aberto com a sua conta (para ver as telas de verdade) e vídeos de demonstração. Os IDs de tela abaixo foram montados a partir da descrição e devem ser conferidos com prints.

## O núcleo

Antes de sair com o barco, abrir o mapa, cruzar temperatura com cor da água e correntes, achar a quebra e salvar o ponto para onde ir.

## Telas

| ID | tela | como chegar | para que serve | componentes principais | estados |
| --- | --- | --- | --- | --- | --- |
| S01 | Entrada / login | / | criar conta, entrar, iniciar teste | formulário, botão Google | vazio, erro, carregando |
| S02 | Escolher região | primeiro acesso, ou menu | ES, RJ ou BA | cartões de região | sem plano (bloqueado) |
| S03 | Mapa principal | depois do login | ver a água | mapa, legenda, seletor de data, botão de camadas, botão GPS | carregando camada, nuvem/sem dado, offline, sem GPS |
| S04 | Painel de camadas | botão no S03 | escolher a camada e a segunda sobreposta | lista de camadas, controle de transparência | camada bloqueada pelo plano |
| S05 | Ajuste de escala | dentro do S04 | faixa de temperatura e clorofila, paleta de cor | controle de faixa duplo, histograma | padrão, ajustado |
| S06 | Detalhe do ponto | tocar no mapa | lat/lon, TSM, clorofila, profundidade, corrente | folha inferior, botão "salvar waypoint" | sem dado no ponto |
| S07 | Lista de waypoints | menu | ver, buscar, ir até o ponto | lista, busca, filtro | vazia, cheia |
| S08 | Detalhe do waypoint | toque no S07 ou no mapa | condições atuais e histórico | gráfico por dias, distância e rumo da posição | sem histórico ainda |
| S09 | Criar / editar waypoint | S06 ou S07 | nome, coordenadas, ícone, nota | formulário de coordenadas (graus / gms) | erro de coordenada |
| S10 | Mapas salvos | menu ou S04 | voltar rápido a uma combinação de camadas | lista | vazia |
| S11 | Baixar para usar sem sinal | menu | guardar a região e o dia no aparelho | seletor de área, barra de progresso | baixando, cheio, desatualizado |
| S12 | GPX | S07 | exportar e importar para o plotter | enviar arquivo, baixar | arquivo inválido |
| S13 | ~~Planos~~ | — | removida: projeto gratuito | — | — |
| S14 | Configurações | menu | unidades, formato de coordenada, conta | interruptores | — |
| S15 | Vento e onda | camada no S04 | previsão por hora | linha do tempo por hora | — |

## Fluxos

```
F01 Planejar a saída
    S03 -> S04 (TSM + clorofila) -> S05 (ajusta faixa) -> S03 -> S06 (toca no ponto) -> S09 (salva)
    cliques no caminho feliz: ~7
    casos: dia nublado sem imagem, ponto fora da região, sem plano

F02 Acompanhar um ponto
    S07 -> S08 (TSM e clorofila dos últimos dias)
    cliques: 2
    casos: waypoint criado hoje sem histórico

F03 Preparar para ficar sem sinal
    S11 (baixa região + data) -> no mar: S03 offline com GPS
    cliques: ~3
    casos: armazenamento do navegador cheio, download interrompido, dado de ontem

F04 Levar os pontos para o plotter
    S07 -> S12 (exportar GPX)
    cliques: 2
    casos: importar GPX com centenas de pontos, coordenada mal formatada

F05 Assinar
    S03 (camada bloqueada) -> S13 -> pagamento -> S03 liberado
    casos: pagamento recusado, teste já usado

F06 Salvar um mapa
    S04 -> "salvar combinação" -> S10
```

## Componentes

| componente | variações | estados | onde |
| --- | --- | --- | --- |
| Mapa | base escura, base clara | carregando, offline | S03, S06, S11 |
| Legenda de cor | contínua, faixas | padrão, ajustada | S03, S05 |
| Seletor de data | dia, hora (vento) | hoje, histórico, sem dado | S03, S15 |
| Controle de faixa duplo | temperatura, clorofila | arrastando | S05 |
| Folha inferior | ponto, waypoint | aberta, recolhida | S06, S08 |
| Item de camada | normal, bloqueada (cadeado) | ativa, inativa | S04 |
| Gráfico de linha | TSM, clorofila | sem dado | S08 |
| Campo de coordenada | graus decimais, graus-min-seg | erro | S09 |
| Botão | principal, secundário, perigo | carregando, desativado | todas |
| Aviso (toast) | sucesso, erro, offline | — | todas |

## Modelo de dados (inferido)

```
Usuário      id, nome, e-mail, unidades (°C, nós), formato_coordenada, região_padrão
             evidência: política de privacidade (nome, e-mail, localização), S14
             confiança: alta

Região       id, nome (ES / RJ / BA), retângulo (lat/lon), pontos conhecidos
             evidência: página /regions/brazil
             confiança: alta

Camada       id, tipo (TSM, clorofila, corrente, altura do mar...), unidade, paleta, plano_mínimo
             evidência: guias de camadas, S04
             confiança: alta

ImagemCamada id, camada_id, região_id, data_hora, endereço dos blocos do mapa, cobertura de nuvem
             evidência: seletor de data, "mostra a última passagem limpa"
             confiança: média

Waypoint     id, usuário_id, nome, lat, lon, ícone, nota, criado_em
             evidência: App Store "waypoints que guardam a condição da água"
             confiança: alta

CondiçãoPonto id, waypoint_id, data, TSM, clorofila, corrente, profundidade, altura do mar
             evidência: "veja TSM, clorofila e camada de mistura mudando ao longo dos dias"
             confiança: alta

MapaSalvo    id, usuário_id, nome, camada_base, camada_sobreposta, faixas, transparência
             evidência: "Saved Maps" e "Saved Overlays" nas notas de versão
             confiança: alta

PacoteOffline id, usuário_id, região_id, data, tamanho  (fica no aparelho)
             confiança: palpite

Assinatura   id, usuário_id, plano (básico / pro), status, teste_até, renova_em
             evidência: compras dentro do app
             confiança: alta
```

Relações: Usuário 1-n Waypoint, Waypoint 1-n CondiçãoPonto, Usuário 1-n MapaSalvo, Região 1-n ImagemCamada, Camada 1-n ImagemCamada, Usuário 1-1 Assinatura.

## Matriz de recursos

Ver `features.csv`. Obrigatório: 16, importante: 10, desejável: 14, fora: 5.

## O que fica fora (não dá ou não deve ser clonado)

- **Registro por Siri e tela de bloqueio**: só existe em app nativo de iPhone.
- **Rastreio AIS de embarcações**: depende de um serviço de dados pago e licenciado.
- **Os pontos de pesca do Salty**: são conteúdo deles. A lista própria de ES/RJ/BA tem que ser montada do zero.
- **Algoritmos e textos deles** (quebras, área produtiva, aulas do "Learn Salty"): a ideia pode ser feita, o código e os textos não.
- **As outras 31 regiões**.

Os dados de satélite em si não são do Salty. São públicos (NOAA, NASA, Copernicus) e qualquer um pode usar. Isso é o que torna o clone viável. As licenças de cada fonte serão conferidas na etapa de arquitetura.

## Tamanho

Telas 15, fluxos 6, entidades 9.

Partes difíceis:
1. **Fluxo de dados**: baixar todo dia os arquivos de satélite, recortar a costa ES/RJ/BA e transformar em imagem de mapa.
2. **Desenhar as camadas no navegador com faixa de cor ajustável** e duas camadas sobrepostas, rodando liso no celular.
3. **Uso sem sinal no navegador**: o espaço é limitado e o iPhone pode apagar dados guardados.

Limitar a ES/RJ/BA reduz bastante a parte 1 (menos dados para processar e guardar), mas não diminui o número de telas.

Tamanho: **M** (algumas semanas) para o núcleo obrigatório no site. Com os itens "importante", fica entre M e L.

## Observação para a etapa de negócio

O Salty já cobre Abrolhos e o Banco Royal Charlotte, mas em inglês, em °F e com preço em dólar. O diferencial natural é português, °C, preço em real e pontos locais.
