# Maximum Dopamine

Protótipo de um pacote de raspadinhas da Brasil Bitcoin. A experiência passa pela abertura do lacre, pela escolha de uma das quatro cartas e pela revelação dos resultados.

## Rodar localmente

Inicie o servidor estático na raiz do projeto.

```sh
python3 -m http.server 4173
```

Depois, abra a página no endereço local. [Abrir o protótipo](http://localhost:4173/)

## Configuração da demonstração

O bloco `scratch-pack-response` do `index.html` contém os dados da rodada. O campo `selected` indica o resultado da carta escolhida, e `color` define a cor da vitrine e da moeda.

Os modelos, ícones e fontes ficam em `assets/`. A versão do Three.js usada pelo projeto e seu aviso de licença ficam em `vendor/`.
