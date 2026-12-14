# Componentes

Sistema próprio. Não há medidas do original porque as capturas não estavam acessíveis, e a marca muda de qualquer forma no /replica-brand.

## Base do sistema

- **Ícones:** Lucide, licença ISC.
- **Fonte:** Inter, licença OFL. Números tabulares em toda leitura de dado.
- **Componentes acessíveis:** Radix, via shadcn/ui.
- **Cores e medidas:** sempre os tokens, nunca hex direto.

## Regras de uso no barco

- **Alvo de toque:** mínimo de 48 px (`touch`). Mão molhada e barco balançando. Botões de mapa e itens de lista seguem isso.
- **Ações principais embaixo:** ficam na metade de baixo da tela, ao alcance do polegar.
- **Dois temas:**
  - **noite** é o padrão, porque deixa o mapa em evidência e não ofusca de madrugada;
  - **sol** é alto contraste para o meio-dia no convés. Alternar fica a um toque no menu do mapa.
- **Unidade sempre visível:** todo número de dado aparece com a unidade e a data do dado ao lado, por exemplo "24,6 °C · imagem de hoje 09h".
- **Painéis sobre o mapa:** usam `glass`, a superfície 92% opaca com desfoque. O texto em cima sempre passa no contraste da superfície opaca.

---

```
Botão
  variantes  principal, secundário, fantasma, perigo
  tamanhos   sm 40px, md 48px (padrão), lg 56px
  estados    padrão, hover, pressionado, foco visível (anel 2px focus, afastado 2px), desativado, carregando
  tokens     principal: bg accent, texto on-accent; secundário: bg surface-raised, borda border; perigo: texto danger
             raio md, fonte base/600
  a11y       <button> de verdade; carregando mantém o rótulo para leitor de tela (aria-busy); desativado com aria-disabled
  usado em   S01, S06, S09, S11, S12
```

```
Botão de mapa (redondo)
  variantes  GPS, camadas, ferramentas, tema
  tamanho    48px, raio pill, glass
  estados    padrão, ativo (ícone accent), GPS seguindo (anel gps), GPS sem sinal (ícone muted + ponto warning), foco
  a11y       aria-label em português ("Centralizar na minha posição"); aria-pressed nos que ligam e desligam
  usado em   S03
```

```
Mapa
  variantes  tema noite (map-base escuro), tema sol (map-base claro)
  estados    carregando camada (barra fina accent no topo), sem dado / nuvem (hachura cloud), offline (selo warning "Sem sinal · dado de 28/11"), fora da região
  camadas    base (Protomaps) → profundidade (deep, isóbatas) → camada A → camada B (opacidade) → setas de corrente → waypoints → posição GPS
  a11y       o mapa não é acessível por leitor de tela; tudo que ele mostra também existe em texto (S06, S07)
  usado em   S03, S06, S11
```

```
Legenda de cor
  variantes  contínua, logarítmica (clorofila), divergente (altura do mar)
  conteúdo   barra da paleta, mínimo e máximo com unidade, marca da faixa escolhida
  estados    padrão, faixa ajustada (mostra "ajustada" + botão restaurar)
  tokens     glass, raio md, texto xs, números tabulares
  usado em   S03, S05
```

```
Seletor de data
  variantes  por dia (satélite), por hora (vento e onda)
  forma      faixa horizontal rolável de pílulas; hoje à direita
  estados    selecionado (bg accent), disponível, sem dado (riscado, não clicável), carregando
  a11y       role=listbox; setas do teclado andam entre datas; anuncia "27 de novembro, nuvem 40%"
  usado em   S03, S15
```

```
Controle de faixa duplo
  variantes  temperatura (°C), clorofila (escala log), corrente (nós)
  partes     histograma da imagem atual atrás, duas alças de 48px, campos numéricos editáveis
  estados    padrão, arrastando (valor flutuante acima da alça), foco
  a11y       duas alças role=slider com aria-valuetext ("24,5 graus"); setas ±0,1, PageUp/Down ±1
  usado em   S05
```

```
Folha inferior
  variantes  ponto (S06), waypoint (S08), camadas no celular (S04)
  alturas    recolhida 132px (sheet-peek), meia tela, cheia
  estados    aberta, recolhida, arrastando
  tokens     surface, raio sheet nos cantos de cima, sombra pop, alça 36×4 border
  a11y       role=dialog com aria-modal=false quando recolhida; Esc fecha; foco volta ao mapa
  usado em   S04, S06, S08
```

```
Leitura de dado (readout)
  conteúdo   rótulo (xs, muted) + valor (readout 32px, tabular) + unidade + origem/data (xs, muted)
  estados    com dado, sem dado ("Sem dado: nuvem"), carregando (esqueleto)
  usado em   S06, S08
```

```
Item de camada
  variantes  normal
  estados    ativa como A, ativa como B, inativa, foco
  conteúdo   miniatura da paleta, nome, unidade, fonte do dado
  a11y       grupo de rádios para A; caixa de seleção para B
  usado em   S04
```

```
Item de lista (waypoint, mapa salvo)
  altura     mínimo 56px
  conteúdo   ícone, nome, linha secundária (coordenada no formato do usuário · distância e rumo da posição)
  estados    padrão, pressionado, deslizar para apagar (com desfazer no aviso)
  usado em   S07, S10
```

```
Campo de texto / coordenada
  variantes  texto, número, coordenada (lat e lon com N/S/L/O)
  estados    padrão, foco (anel focus), erro (borda danger + mensagem embaixo), desativado
  tokens     borda border-input, bg bg, raio md, altura 48px
  regras     coordenada aceita graus decimais, graus e minutos, e graus, minutos e segundos, com vírgula ou ponto; mostra a conversão embaixo enquanto digita
  a11y       <label> visível; erro em aria-describedby
  usado em   S01, S09, S14
```

```
Gráfico de linha
  variantes  TSM, clorofila, corrente
  conteúdo   linha accent, pontos por dia, eixo com unidade, buraco quando não há dado (não ligar os pontos)
  estados    sem histórico ("O histórico começa a contar a partir de hoje"), carregando
  a11y       tabela com os mesmos dados logo abaixo, recolhida
  usado em   S08
```

```
Aviso (toast)
  variantes  sucesso, erro, offline, com ação ("Desfazer")
  posição    acima da folha inferior; some em 4s; o de erro fica até fechar
  a11y       role=status (sucesso) ou role=alert (erro)
  usado em   todas
```

```
Barra de progresso de download
  conteúdo   área, tamanho estimado em MB, porcentagem, botão cancelar
  estados    baixando, pausado sem sinal, concluído, falhou, espaço insuficiente
  usado em   S11
```

```
Marcador de waypoint e posição
  waypoint   gota 28px, cor waypoint, ícone on-waypoint, nome aparece a partir do zoom 9
  posição    círculo gps 16px com borda branca 3px e cone de rumo; halo de precisão gps 15%
  usado em   S03
```
