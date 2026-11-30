# Otimizações de renderização

O commit `f89d608` serviu de referência. As mudanças reaproveitam cálculos e desenhos quando as entradas são iguais, preservando as dimensões, as fórmulas de movimento, as cores e a ordem das operações que produzem cada quadro.

## Estratégias

- **Pacote e emblema.** Os canais RGB da luz são preenchidos uma vez, e os termos das normais que dependem de uma única coordenada são calculados por linha ou coluna. O reflexo, a sombra e o emblema reaproveitam o último quadro para entradas idênticas. O desenho da embalagem é refeito quando mudam as dimensões do Canvas. Os caches são invalidados ou repintados na recuperação de contexto.
- **Lacre e abertura.** A geometria do bocal é reaproveitada quando o rasgo mantém a mesma extensão. O rolo também considera o levantamento da tira. Segmentos vizinhos compartilham o cálculo do ponto em comum. As cores do feixe são reaproveitadas para a mesma opacidade. A costura, os rastros de luz, a fita e o confete calculam fatores invariantes fora dos laços que os usam.
- **Glitter e flutuação.** A luz da carta é repintada quando os parâmetros que afetam o brilho mudam. Flocos com orientação de brilho zero dispensam a exponencial. O seno e o cosseno fixos de cada floco são calculados na criação, e o ganho de interpolação do mouse é calculado apenas nos quadros em que alguma carta precisa dele.
- **Raspagem e moeda.** O Canvas que guarda traços e a amostra de cobertura são alocados sob demanda e liberados ao revelar a carta. A recoloração do traço salvo aguarda o próximo uso, mantendo a atualização imediata dos pixels visíveis. O padrão de desenho é recriado quando o traço ou a varredura usa uma nova versão da arte. O movimento da moeda compartilha o cálculo do seno entre a inclinação e o deslocamento.

## Medições locais

| Operação e cenário | Original | Otimizado |
| --- | ---: | ---: |
| Envios do reflexo ao Canvas em 384 poses iguais | 384 | 1 |
| Renderizações do emblema no ensaio de poses repetidas | 181 | 3 |
| Avaliações da curva do lacre durante a pausa simulada | 234 | 0 |
| Repinturas de glitter em 36 amostras com poses repetidas e redimensionamento | 36 | 20 |
| Chamadas a `Math.exp` do glitter em 16 quadros com poses variadas | 9.920 | 4.937 |
| Chamadas a `Math.exp` no ensaio de raspagem manual | 6.622 | 480 |
| Contextos auxiliares na revelação automática de uma carta | 2 | 0 |

O recálculo de 24 campos de normais de 180 × 252 levou uma mediana de 351,51 ms no original e 232,82 ms na versão otimizada, em três rodadas locais com aquecimento. Essa medição isola o cálculo em Node.js.

## Revisão e validação

O subagente revisor leu os mesmos trechos do commit de referência antes de cada lote e comparou com a versão editada depois. A revisão verificou a ordem dos sorteios, os valores de entrada do desenho, a cadência das animações e a recuperação dos contextos.

Os ensaios em Node.js compararam as normais e 192 quadros RGBA da iluminação byte a byte. A fita, o confete, as partículas, o glitter, a raspagem e a revelação automática foram comparados por argumentos e sequências de desenho, com relógios e sementes controlados. As contagens da tabela se referem aos cenários simulados. A checagem visual fica delimitada aos buffers comparados e aos comandos Canvas e WebGL exercitados nesses ensaios.

## Segunda rodada

A versão ao fim da primeira rodada serviu de nova referência. O revisor comparou o mesmo trecho antes e depois de cada alteração, inclusive a recuperação de contexto com o Canvas do emblema temporariamente sem largura.

- **Moeda e traço.** A restauração do fundo se limita à área percorrida pela moeda, com uma margem de pixel. A primeira pintura de cada destino e a recuperação de contexto restauram o fundo completo. A projeção da raspagem reaproveita os coeficientes de cada evento, e as cerdas reutilizam as coordenadas finais ao longo do gesto.
- **Textura e partículas.** O relevo é calculado com três linhas de números de 32 bits em rotação. Os pixels usam a mesma semente e a mesma ordem de amostragem. O glitter atualiza cor e opacidade quando mudam. As partículas da raspagem salvam o estado do Canvas uma vez por quadro. Os termos quadráticos da máscara de cobertura são reaproveitados por linha e por coluna.
- **Lacre e WebGL.** Os quatro gradientes do lacre são reaproveitados enquanto coincidirem seus parâmetros e a configuração do Canvas. O emblema configura a viewport quando mudam as dimensões ou a densidade de pixels e invalida a configuração na recuperação do contexto. Na geometria, cada vértice é classificado pela profundidade uma vez. A textura e a cor do material são atualizadas ao trocar de moeda.

| Operação e cenário | Após a primeira rodada | Após a segunda rodada |
| --- | ---: | ---: |
| Pixels copiados por atualização recortada da moeda em 672 × 960 | 422.016 | 320.320 |
| Bytes temporários do relevo em 704 × 1.007 | 2.835.712 | 8.448 |
| Atribuições de `globalAlpha` do glitter em 16 quadros | 9.936 | 7.442 |
| Chamadas a `save` das partículas no ensaio de raspagem manual | 3.148 | 76 |
| Gradientes criados em 421 quadros simulados do lacre | 1.382 | 388 |
| Configurações da viewport no ensaio do emblema | 48 | 5 |

As 26.400 amostras de projeção e os bytes RGBA do relevo em 21 tamanhos coincidiram. Os testes de Canvas simulados compararam 224 quadros da moeda, incluindo trocas de destino e recuperação de contexto, e os estados de desenho do lacre com e sem filtro. Os UVs e a ordem dos triângulos foram preservados na comparação com o modelo de moeda do projeto.
