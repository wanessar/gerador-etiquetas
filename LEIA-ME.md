# Gerador de Etiquetas

Site estático (sem servidor) para gerar etiquetas de identificação por código ou descrição.
Tamanhos: Pequena, Média, Média grande e Grande. Imprime em A4 ou baixa PDF.

## Como colocar no GitHub (GitHub Pages)

1. Crie um repositório novo no GitHub (ex.: `gerador-etiquetas`).
2. Clique em **Add file → Upload files** e envie **todo o conteúdo desta pasta**
   (index.html, atualizar.html, pastas css, js, img, data e vendor). Clique em **Commit changes**.
3. Vá em **Settings → Pages**. Em *Source* escolha **Deploy from a branch**,
   branch **main** e pasta **/ (root)**. Salve.
4. Em 1 a 2 minutos o endereço do site aparece nessa mesma tela. Esse é o link que você passa para o pessoal.

## Como atualizar a base de produtos

1. Abra `atualizar.html` no site (link "Atualizar base" no rodapé).
2. Arraste a planilha Consulta Saldo Estoque (aba **Dados**).
3. Baixe o `produtos.json` gerado.
4. No GitHub, entre na pasta `data`, **Add file → Upload files**, envie o `produtos.json` (substitui o antigo) e **Commit changes**.

## Estrutura

- `index.html` – tela principal
- `atualizar.html` – converte a planilha em `data/produtos.json`
- `data/produtos.json` – base (código, descrição e armazéns)
- `js/labels.js` – tamanhos, ajuste automático do texto, impressão e PDF
- `js/app.js` – busca, lista e telas
- `img/` – logo (SVG e PNG) e mascote
- `vendor/` – bibliotecas jsPDF e SheetJS (já incluídas, o site não depende de internet para elas)
