# Maximum Dopamine

Protótipo de um pacote de raspadinhas da Brasil Bitcoin. A experiência passa pela abertura do lacre, pela escolha de uma das quatro cartas e pela revelação dos resultados.

Uma frase no topo orienta cada etapa com uma transição de desfoque que respeita a preferência por movimento reduzido. A carta premiada fica em destaque por 1,5 segundo a partir da revelação. Depois, as cartas saem automaticamente e aparece a opção de abrir outro pacote.

## Rodar localmente

Inicie o servidor estático na raiz do projeto.

```sh
python3 -m http.server 4173
```

Depois, abra a página no endereço local. [Abrir o protótipo](http://localhost:4173/)

## Configuração da demonstração

O bloco `scratch-pack-response` do `index.html` contém os dados da rodada. O campo `selected` indica o resultado da carta escolhida, e `color` define a cor da vitrine e da moeda.

Os modelos, ícones e fontes ficam em `assets/`. A versão do Three.js usada pelo projeto e seu aviso de licença ficam em `vendor/`.

## Sons

Os arquivos em `assets/audio/` são os MP3 fornecidos para o protótipo.

| Arquivo | Momento |
| --- | --- |
| `tear.mp3` | Rasgar o lacre |
| `sparkle.mp3` | Feixe de luz e partículas |
| `pop.mp3` | Lacre se soltando e confetes |
| `scratch.mp3` | Raspagem e revelação das cartas restantes |
| `victory.mp3` | Revelação do valor ganho |
| `music.mp3` | Trilha de fundo em loop |
