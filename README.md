# 📊 Gerenciador de Colunas CSV

Uma aplicação web simples, leve e responsiva para visualizar, reorganizar e renomear colunas de arquivos CSV e Excel. Ideal para analistas de dados, profissionais de ETL, e qualquer pessoa que deseje manipular rapidamente a estrutura de dados tabulares direto no navegador.

## 🚀 Funcionalidades

- 📁 Importar arquivos `.csv`, `.xlsx` e `.xls`
- ✏️ Renomear colunas
- 🔀 Reordenar colunas (movendo antes de outra ou para o final)
- 💾 Exportar como CSV ou Excel
- 📥 Salvar e carregar perfis de organização
- 📐 Ajuste automático de colunas
- 🔍 Filtro e busca por colunas nos menus suspensos
- 🌐 Totalmente client-side (nenhum dado é enviado para servidores)

## 📦 Tecnologias Utilizadas

- HTML5 + CSS3 (com suporte responsivo)
- JavaScript puro (sem frameworks)
- [PapaParse](https://www.papaparse.com/) - para leitura de arquivos CSV
- [SheetJS (xlsx)](https://sheetjs.com/) - para leitura e escrita de arquivos Excel

## 📁 Como Usar

1. Clone este repositório ou baixe os arquivos:
    ```bash
   git clone https://github.com/RannyZyzz/gerenciador-colunas-csv.git
    ```

2. Abra o arquivo `index.html` em qualquer navegador moderno:

   ```bash
   open index.html
   ```

3. Use a interface para:

   * Carregar um arquivo
   * Reorganizar ou renomear colunas
   * Salvar os dados em CSV/Excel
   * Salvar ou carregar um perfil de reorganização

## 🧩 Estrutura do Projeto

```
📁 gerenciador-colunas-csv/
├── index.html         # Página principal com toda a lógica JS embutida
└── README.md          # Este arquivo
```

## 🧠 Lógica de Perfil

O recurso de "perfil" permite salvar um JSON com:

* Ordem original e nova das colunas
* Nomes antigos e novos
* Índices antigos e novos

Assim, você pode aplicar o mesmo padrão de colunas em múltiplos arquivos CSV/Excel.

## 🛠️ Melhorias Futuras

* Suporte a múltiplas abas ou visualização completa de dados
* Edição direta das células (modo planilha)
* Suporte a arrastar-e-soltar colunas
* Temas claro/escuro

## ✅ Requisitos

* Navegador moderno (Chrome, Firefox, Edge, Safari)
* Não é necessário servidor ou instalação

## ⚖️ Licença

Este projeto está licenciado sob a [MIT License](LICENSE).

---

### 👤 Autor

Desenvolvido por **[Ranniêr Reis](https://github.com/RannyZyzz)**.
Contribuições, feedbacks e melhorias são sempre bem-vindos!
