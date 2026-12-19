# Gerenciador de Colunas

Ferramenta estática para reorganizar, renomear, ocultar e exportar colunas de CSV e Excel. Tudo roda no navegador: o conteúdo da planilha não é enviado a um servidor.

Útil para quem precisa ajustar o cabeçalho de um arquivo antes de importá-lo em outro sistema, sem instalar Python, sem planilha online e sem criar conta.

## O que faz

- Abre `.csv`, `.xlsx` e `.xls`, inclusive Excel com várias abas
- Permite escolher codificação e separador do CSV (UTF-8, Windows-1252, vírgula, ponto e vírgula, tabulação)
- Reordena e renomeia colunas, e oculta colunas da pré-visualização e da exportação
- Mostra quantas linhas existem no arquivo e quantas estão na pré-visualização
- Exporta CSV com UTF-8 BOM (para o Excel no Windows) e Excel, preservando `0` e `false`
- Salva e reaplica um perfil JSON. Colunas novas do arquivo não somem, e um arquivo que já veio renomeado ainda pode ser reconhecido
- Ajusta a largura das colunas visíveis ao texto da pré-visualização

## Privacidade

A leitura, a edição e a exportação acontecem na memória do navegador. Não há analytics nem cookies de rastreamento. A hospedagem só entrega os arquivos do site. O perfil JSON guarda a organização das colunas, não as células. Detalhes na seção [Privacidade](index.html#privacidade) da página.

## Como usar no computador

```bash
git clone https://github.com/RannyZyzz/gerenciador_de_colunas_e_planilhas.git
cd gerenciador_de_colunas_e_planilhas
```

Abra `index.html` em um navegador moderno (Chrome, Edge, Firefox ou Safari). Os scripts são arquivos comuns, sem etapa de build.

Se preferir servir a pasta:

```bash
python3 -m http.server 8080
```

Depois acesse `http://localhost:8080`. Há um arquivo de exemplo em `exemplos/clientes.csv` com acentos, zero, `false`, vírgula no cabeçalho e quebra de linha.

## Publicar de graça

O site é uma pasta estática. Não há comando de build: a raiz do repositório é o site.

### GitHub Pages

1. Faça merge deste projeto na branch padrão (`master`).
2. No GitHub, abra **Settings → Pages**.
3. Em **Build and deployment**, escolha **Deploy from a branch**.
4. Selecione a branch `master` e a pasta **`/ (root)`**. Salve.
5. Alguns minutos depois a página fica em `https://rannyzyzz.github.io/gerenciador_de_colunas_e_planilhas/`.

Topics sugeridos para o repositório: `csv`, `excel`, `xlsx`, `javascript`, `spreadsheet`, `github-pages`, `privacy`.

### Cloudflare Pages

1. Crie um projeto apontando para este repositório.
2. Deixe o comando de build vazio.
3. Use a raiz (`.`) como diretório de saída.
4. O arquivo `_headers` aplica uma Content-Security-Policy nesse ambiente.

Se o endereço publicado não for o do GitHub Pages, atualize `canonical` e `og:url` em `index.html`, além de `robots.txt` e `sitemap.xml`.

## Estrutura

```
gerenciador_de_colunas_e_planilhas/
├── index.html
├── styles.css
├── js/
│   ├── core.js          # CSV, perfil, contagens (sem DOM)
│   ├── pix.js           # BR Code Pix de valor livre
│   └── app.js           # interface
├── vendor/              # Papa Parse 5.7.2 e SheetJS 0.20.3
├── exemplos/clientes.csv
├── tests/core.test.mjs
├── tests/pix.test.mjs
├── LICENSE
└── README.md
```

## Perfis

Salvar perfil gera um JSON versão 2:

```json
{
  "version": 2,
  "columns": [
    { "originalName": "Nome, completo", "name": "nome", "order": 0, "hidden": false }
  ]
}
```

Perfis antigos, no formato de lista com `old_name`, `new_name`, `old_index` e `new_index`, continuam válidos. Ao aplicar:

- a correspondência começa pelo nome original da coluna;
- se o arquivo já chegou com o nome novo, esse nome também serve;
- colunas do arquivo que o perfil não cita ficam no final e a página avisa;
- colunas do perfil que não existem neste arquivo são ignoradas, sem desfazer o resto.

## Testes

```bash
node --test tests/core.test.mjs tests/pix.test.mjs
```

O teste de interface (`tests/browser.test.mjs`) usa Playwright e é opcional. Sem o pacote instalado, ele é ignorado.

## Bibliotecas

Papa Parse 5.7.2 (MIT) e SheetJS 0.20.3 (Apache-2.0) estão em `vendor/`, com hashes e SRI anotados em `vendor/README.md`. A interface escreve os valores da planilha com `textContent`, não com `innerHTML`.

## Licença

[MIT](LICENSE). Desenvolvido por [Ranniêr Reis](https://github.com/RannyZyzz).
