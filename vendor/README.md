# Bibliotecas incluídas

A página carrega estas cópias locais, com versão fixa. Não há dependência de CDN em tempo de execução, e o arquivo `xlsx-latest` não é usado. O SheetJS recomenda copiar o script para o site, e a última versão publicada no npm (`0.18.5`) ficou para trás das correções de segurança da série 0.20.

Se algum dia a página voltar a apontar para um CDN, use a URL exata e o SRI abaixo, com `crossorigin="anonymous"`. Um alias como `xlsx-latest` não pode receber SRI, porque o arquivo muda.

## Papa Parse 5.7.2

- Licença: MIT (`LICENSES/papaparse-MIT.txt`)
- Origem: https://cdn.jsdelivr.net/npm/papaparse@5.7.2/papaparse.min.js
- Arquivo: `papaparse-5.7.2.min.js`
- SHA-256: `d2009fd09efaec312e3174c4b6c91ea9b6bf7896cab171de79794d535cb1910a`
- SRI: `sha384-/HGnRi2Ej2h2bnS4VpWRnrB7uyzCvpJC32TbogOmorvnZYHNXz3bd73C42Msq7a2`

```html
<script
  src="https://cdn.jsdelivr.net/npm/papaparse@5.7.2/papaparse.min.js"
  integrity="sha384-/HGnRi2Ej2h2bnS4VpWRnrB7uyzCvpJC32TbogOmorvnZYHNXz3bd73C42Msq7a2"
  crossorigin="anonymous"></script>
```

## SheetJS Community Edition 0.20.3

- Licença: Apache-2.0 (`LICENSES/sheetjs-apache-2.0.txt`)
- Origem: https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js
- Arquivo: `xlsx-0.20.3.full.min.js`
- SHA-256: `cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41`
- SRI: `sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT`

```html
<script
  src="https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js"
  integrity="sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT"
  crossorigin="anonymous"></script>
```

O npm não distribui o 0.20.3. A cópia acima veio do CDN oficial do SheetJS, que é a fonte documentada para o script de navegador.
