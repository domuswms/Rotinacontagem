# Contagem Cíclica — Cruzamento Estoque × Curva ABC

Ferramenta simples e 100% local (roda no navegador, sem backend e sem banco de dados) para gerar a lista de produtos que precisam de contagem física, priorizados pela Curva ABC.

## O que ela faz

1. Você sobe duas planilhas (`.xlsx`, `.xls` ou `.csv`):
   - **Estoque**: precisa ter colunas de SKU, Estoque físico e Estoque disponível.
   - **Curva ABC**: precisa ter colunas de Código e Classificação (A/B/C).
2. A ferramenta cruza as duas pelo código do produto.
3. Filtra os itens com **Estoque disponível** igual a `0` (sem estoque), **negativo**, ou igual a `1` unidade.
4. Ordena por prioridade: **Classificação ABC** (A → B → C → não classificado) e, dentro de cada classe, pela situação (negativo → zero → 1 unidade) e depois pelo volume de vendas.
5. Mostra um relatório em tela, com filtros e busca, e permite exportar para `.xlsx` ou imprimir.

Nada é salvo em nenhum servidor — o processamento inteiro acontece no navegador do usuário. Ao recarregar a página, tudo é limpo.

## Como usar

Basta abrir o `index.html` num navegador (Chrome, Edge, Firefox). Não precisa de instalação, servidor ou build.

### Publicar no GitHub Pages (opcional)

1. Crie um repositório no GitHub e suba os arquivos (`index.html`, `app.js`, `README.md`).
2. Em **Settings → Pages**, selecione a branch (ex: `main`) e a pasta raiz (`/`).
3. Em alguns minutos a ferramenta estará disponível em `https://SEU-USUARIO.github.io/NOME-DO-REPO/`.

## Reconhecimento de colunas

A ferramenta detecta automaticamente os nomes das colunas mesmo com pequenas variações (acentos, maiúsculas/minúsculas). Ela procura por:

**Planilha de Estoque:**
- SKU / Código
- Descrição do produto / Descrição / Produto
- Estoque físico
- Estoque disponível
- Localização (opcional)

**Planilha Curva ABC:**
- Código
- Classificação
- Quantidade (opcional, usado como critério de desempate e mostrado como referência)
- Valor (opcional)

Se algum arquivo tiver múltiplas linhas para o mesmo código (variações de nome do produto, por exemplo), a ferramenta consolida automaticamente pegando a **melhor classificação** encontrada (A é melhor que B, que é melhor que C) e somando as quantidades.

## Itens sem classificação ABC

Produtos cujo SKU não é encontrado na planilha da Curva ABC entram no relatório marcados como **"N/C" (não classificado)** e ficam com prioridade mais baixa (depois de A, B e C) — assim você não deixa de contá-los, mas eles não competem com os itens que já sabidamente vendem mais.

## Personalização rápida

Todo o comportamento está em `app.js`. Pontos comuns de ajuste:

- **Critério de contagem** (função `classifySituacao`): hoje considera Estoque disponível. Para usar Estoque físico, troque a variável usada dentro dessa função.
- **Ordem de prioridade** (dentro de `buildReport`, no `.sort(...)`): hoje é Classe → Situação → Volume de vendas.
- **Cores e visual**: no `index.html`, dentro do bloco `<style>`, nas variáveis CSS em `:root`.
