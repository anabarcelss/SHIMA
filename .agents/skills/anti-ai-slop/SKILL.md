---
name: anti-ai-slop
description: >-
  Protocolo obrigatório de design e engenharia de interface para impedir que
  páginas, componentes, modais, textos e estilos CSS do frontend SHIMA
  pareçam genéricos ou gerados por IA (AI Slop). Ative e execute esta skill
  antes, durante e depois de qualquer criação ou alteração em html/, css/ ou
  renderização DOM em js/.
---

# Anti-AI Slop — Diretrizes Executáveis de UI/UX (SHIMA)

> Referência base: vídeo *"Por Que os Sites Feitos com IA Parecem Todos Iguais?"* (Augusto Galego — https://www.youtube.com/watch?v=4fk1IgogxXA) e suas 4 fontes técnicas (*Spot the Slop* de Kosta Canatselis, *LLM UI Smells & How to Avoid Them*, *Anthropic `frontend-design` SKILL.md* e *Refero / Thiago `@xikotadesign`*).

---

## Filosofia Central — O Movimento Motivado (Zero Design Sem Autor)

*AI Slop* não é necessariamente uma interface quebrada ou desalinhada — é **design sem autoria**: a média estatística de milhares de templates genéricos, renderizada de forma limpa, mas sem intenção de produto.

Três mecanismos fazem LLMs produzirem *AI Slop* quando não recebem restrições claras:
1. **Convergência para a Média Estatística (*Distributional Convergence*):** sem direção explícita, o modelo escolhe o padrão mais frequente do treinamento (fonte `Inter`, gradiente roxo/azul, 3 cards simétricos com sombra cinza e o mesmo raio de borda em tudo).
2. **Armadilha da Extravagância (*RLHF Flamboyance Trap*):** o modelo tenta "parecer caprichado" empilhando badges pulsantes, brilhos, bordas extras e textos promocionais vazios em vez de aplicar contenção e clareza funcional.
3. **Vazamento de Contexto (*Context Leakage*):** detalhes técnicos do prompt, do banco ou da arquitetura escapam para rótulos e subtítulos vistos pelo usuário final.

### Regra de Ouro (Cinema aplicado à UI)
No cinema, um movimento de câmera sem motivo narrativo é exibicionismo. Na interface do SHIMA, **cada cor, borda, sombra, animação, badge e palavra precisa cumprir uma destas 3 funções reais**:
- orientar onde o usuário está;
- comunicar uma mudança real de estado;
- reduzir atrito até a próxima ação importante.

**Se um elemento visual existe apenas porque "parecia simples demais sem ele", delete-o.**

---

## Passada 1 — Pré-Código: Intenção, Domínio Shima e Hierarquia

Antes de escrever uma linha de HTML, CSS ou DOM em JS, defina mentalmente em 4 pontos objetivos o que esta alteração precisa entregar:

### 1. Identifique qual das 2 superfícies do SHIMA você está editando
As duas frentes do projeto têm ritmos e objetivos opostos — **nunca misture a estética de uma na outra**:

- **Jornada Mobile do Cliente** (`html/index.html`, `html/cardapio.html`, `html/carrinho.html`, `html/pagamento.html`, `html/login.html`, `html/cadastro.html`, `html/perfil.html`, `html/relatar-erro.html`):
  - Mobile-first (`390px`), calorosa, apetitosa e legível com uma mão só.
  - Prioriza fotografia real dos pratos, preço imediato, leitura escaneável e **1 CTA principal óbvio por tela**.
- **Operação de Balcão do PDV e Admin** (`html/pdv.html`, `html/admin.html`):
  - Utilitária, rápida e de alta densidade legível em monitores de balcão (`1280px–1366px`).
  - Zero floreio de landing page; foco em velocidade operacional, atalhos de teclado (`F2`–`F12`, `?`, `ESC`), números tabulares (`font-variant-numeric: tabular-nums`) e feedback imediato de estado.

### 2. Ancore-se nos Tokens Reais da Marca Shima (Nunca Invente Paleta Paralela)
- **Identidade de cor semântica:**
  - Carmim institucional: `#950606` (destaques de marca, alertas críticos/ações destrutivas conforme contexto).
  - Dourado Shima: `#C9A463` / `#A88242` / `#F3E2BE` (ação primária, foco `:focus-visible`, seleção ativa).
  - Superfícies escuras: `#141418`, `#1B1B20`, `#23232A` e papel/recibo `#F7F5EC` (respeitando também o tema claro `html[data-theme="light"]` / `body[data-theme="light"]` em `css/pdv.css`).
  - **Nomeie tokens pelo que eles fazem** (`--color-primary`, `--color-danger`, `--bg-surface`, `--row-selected-bg`), nunca por efeitos decorativos (`--gradient-start`, `--glow-purple`).
- **Tipografia com autoria já definida no projeto:**
  - `Montserrat` para títulos/display;
  - `Poppins` para corpo, botões e formulários;
  - `Consolas` / `--font-mono` **exclusivamente** para valores monetários, contadores tabulares, códigos e teclas `<kbd>` — nunca para enfeitar rótulos comuns.
  - **Nunca** importe `Inter` ou substitua a família tipográfica do projeto por padrões de template SaaS.
  - Mantenha comprimento de linha confortável (`<= 80` caracteres) em blocos de leitura.

### 3. Quebre a Uniformidade com Hierarquia Intencional
- O *AI Slop* aplica o mesmo `padding`, o mesmo `border-radius` e a mesma altura de card em tudo, deixando a tela plana ("tudo gritando no mesmo volume").
- **Faça o primário dominar e o secundário recuar:** destaque claramente a área principal (ex.: lista de itens/total na comanda ou card do prato com botão de compra) e torne metadados auxiliares menores, mais silenciosos e sem bordas pesadas.
- **Evite o reflexo de "3 cards simétricos iguais"** a menos que haja exatamente 3 itens equivalentes por requisito real de negócio.

### 4. Repertório Visual para Telas Inéditas
- Ao alterar telas existentes, respeite e refine o sistema visual real já construído em `css/`.
- Se a tarefa pedir uma **página totalmente inédita** fora da linguagem atual, alinhe direção estética e referências reais com o usuário durante o `/grill-me` antes de codar, em vez de deixar o modelo preencher a folha em branco no piloto automático.

---

## Passada 2 — Durante o Código: Lista Negra dos 8 *UI Smells*

Audite o código enquanto escreve. **Qualquer ocorrência abaixo deve ser bloqueada e corrigida imediatamente:**

### Smell 1 — *Monospace Eyebrows* e Mobiliário Tático
- **Proibido:** carimbar rótulos minúsculos em caixa alta com letras espaçadas e fonte monoespaçada acima de cada título (ex.: `01 // MÓDULO PEDIDOS — ATIVO`, `// SYSTEM STATUS: OK`) ou colocar numeração `01 / 02 / 03` em blocos que não são uma sequência real.
- **Correto:** deixe o próprio título comunicar a seção (`Pedidos / Delivery`, `Meus Endereços`). Use numeração apenas quando houver sequência real de passos (como `1. Cardápio → 2. Carrinho → 3. Pagamento`).

### Smell 2 — *Context Leakage* (Vazamento Técnico na Interface)
- **Proibido:** expor implementação, arquitetura, banco ou instruções do prompt ao usuário final (ex.: *"Sincronizado via SSE com fallback 30s"*, *"Salvo em localStorage sem PII"*, *"customer_id não vinculado"*).
- **Correto:** fale apenas na língua da pessoa usando o produto (*"Ao vivo"*, *"Salvo localmente (não confirmado)"*, *"Selecione um cliente"*).

### Smell 3 — *Telemetria Falsa* e Badges Pulsantes Sem Motivo
- **Proibido:** pontos luminosos pulsando ou selos `ATIVO`, `ONLINE`, `VERIFICADO`, `SISTEMA PRONTO` em elementos estáticos ou estados normais perpétuos.
- **Correto:** badges e pílulas existem somente para **estados dinâmicos, críticos ou fora do padrão** (ex.: `Caixa Fechado`, `Pago: Não`, `Restaurante Fechado`, `Reconectando...`, ou conexão SSE realmente aberta `Ao vivo` com respeito obrigatório a `prefers-reduced-motion`).

### Smell 4 — Monocultura Roxo/Indigo/Aurora e *Glassmorphism* Gratuito
- **Proibido:** `#6366f1`, `#8b5cf6`, gradientes diagonais roxo→azul/ciano, *blobs* desfocados no plano de fundo ou `backdrop-filter: blur(...)` puramente ornamental.
- **Correto:** superfícies sólidas, contraste limpo e uso contido do gradiente dourado institucional apenas no CTA primário da marca.

### Smell 5 — *Card Inception* e "Fingernail Cards"
- **Proibido:** empilhar card com borda dentro de card com borda dentro de card em grids automáticos genéricos, ou colocar abas/linhas coloridas decorativas gratuitas no topo/lateral de painéis que não representam seleção nem status real.
- **Correto:** separe blocos internos com espaço em branco (`gap`/`padding`), linhas divisórias sutis (`border-bottom`) e diferença de escala/peso tipográfico.

### Smell 6 — Emojis Decorativos em Títulos, Botões e Navegação
- **Proibido:** prefixar botões, cabeçalhos `h1`–`h6`, abas ou badges com emojis de IA (`✨`, `🚀`, `🔥`, `💡`, `🎉`).
- **Correto:** use texto limpo; quando um ícone acelerar o reconhecimento visual, use SVG inline minimalista com `stroke-width` consistente e `aria-hidden="true"`.

### Smell 7 — *Copy* Performativa de Startup ("Marketing Slop")
- **Proibido:**
  - Chavões corporativos vazios (*"Eleve sua experiência"*, *"Potencialize seu fluxo"*, *"Desbloqueie"*, *"Plataforma completa"*, *"Não é apenas um X — é um Y"*).
  - Palavra única isolada em itálico/cor diferente no meio de título apenas para parecer "moderno".
  - Subtítulo ao lado de botão que apenas repete o que o botão já diz, ou botão desabilitado usado como frase de instrução longa.
- **Correto:** português direto, humilde e específico na voz ativa. O CTA diz exatamente o que acontece (`Salvar endereço`, `Fechar conta`, `Limpar filtros`) e mantém o mesmo vocabulário até o feedback (`Endereço salvo`, `Conta fechada`).

### Smell 8 — A Armadilha *"Tasteful AI"* de 2ª Ordem
- **Proibido:** tentar fugir do template roxo caindo no contra-clichê estatístico da IA (fundo creme/aveia `#F4F1EA` + serifa editorial gigante + acento terracota `#D97757` + barras `//` nos títulos).
- **Correto:** respeite o domínio real do restaurante **Shima Culinária Oriental** e a sobriedade prática de um balcão de restaurante.

---

## Passada 3 — Pós-Código: *Unhappy Paths*, Piso Técnico e Auto-Crítica

Antes de dar qualquer mudança de front-end por concluída, pare e revise estes 4 blocos:

### 1. Caminhos Infelizes (*Unhappy Paths*) — Onde a IA Costuma Falhar
A IA acerta o "caminho feliz" com dados de demonstração, mas esquece o uso real. Toda tela/componente alterado deve tratar deliberadamente:
- **Estados Vazios Acionáveis:** nunca deixe uma tabela, busca ou comanda vazia com um texto morto. Diga em uma frase o motivo e ofereça a próxima ação (ex.: botão `Limpar filtros`, `Abrir Catálogo (F3)`).
- **Carregamento e Concorrência:** forneça estado de espera claro (skeleton ou botão ocupado) e trava `enviando` contra duplo clique.
- **Erros Humanos e Direcionais:** explique o que aconteceu e o que fazer em seguida, sem pedir desculpas genéricas e sempre passando respostas da API por `obterMensagemErroSegura`.

### 2. *Progressive Disclosure* (Divulgação Progressiva)
- **Não exiba tudo ao mesmo tempo.** Mostre inicialmente apenas os controles necessários para a etapa atual da jornada; ações secundárias, formulários de edição, opções avançadas (`Mais Opções F12`) e confirmações destrutivas em 2 passos abrem apenas quando solicitados.

### 3. Piso Inegociável de Qualidade, Acessibilidade e Segurança SHIMA
- **Contraste WCAG 2.1 Nível AA:** mínimo **`4,5:1`** para texto normal e **`3:1`** para texto grande, bordas de controles, ícones essenciais e `:focus-visible` (validado tanto no tema escuro quanto no tema claro do PDV).
- **Movimento com propósito:** animações somente para responder à ação do usuário ou sinalizar mudança real de estado — nunca *fade-in* genérico em cada seção — e sempre respeitando `@media (prefers-reduced-motion: reduce)`.
- **Especificidade CSS limpa:** verifique se regras novas não colidem nem anulam espaçamentos/cores de seletores existentes.
- **Responsividade real:** validar sem scroll horizontal até **`390px`** (mobile cliente/admin) e em **`1280px–1366px`** (balcão PDV).
- **Segurança estrutural:** `<html lang="pt-BR">`, **zero** `style=` inline em `html/*.html`, **zero** `innerHTML`/`outerHTML`/`createElementNS` e **zero** `window.confirm`.

### 4. Pausa de Auto-Crítica + Regra de Chanel
Antes de finalizar, faça uma pausa real e responda honestamente:
1. *Esta tela parece pertencer especificamente ao Shima Culinária Oriental — ou poderia ser qualquer template de IA?*
2. *Para onde o olho vai no primeiro segundo? Existe algo competindo com a ação principal?*
3. **Regra de Chanel:** *olhe para a tela pronta e remova pelo menos 1 acessório desnecessário (uma borda redundante, um selo estático, um subtítulo óbvio ou uma animação gratuita).*

---

## Checklist Rápido de Auditoria (15 segundos)

| Critério | Passa | Red Flag (Corrigir Antes de Entregar) |
| :--- | :--- | :--- |
| **Motivação** | Cada cor, borda e transição orienta o usuário ou indica mudança real de estado. | *"Ficou simples demais sem esse brilho/borda."* |
| **Identidade Shima** | Usa tokens reais (`#950606`, `#C9A463`, `#141418`, `Montserrat`/`Poppins`). | Fonte `Inter`, gradiente `#6366f1`→`#8b5cf6` ou bege+terracota `#D97757`. |
| **Eyebrows & Números** | Títulos diretos; números só em sequências reais. | `01 // OVERVIEW — ACTIVE` acima de um `h2`. |
| **Telemetria** | Badges apenas para estados dinâmicos ou críticos. | Ponto piscando ou selo `ATIVO`/`VERIFICADO` em item estático. |
| **Copy & Vazamento** | Português claro, voz ativa, vocabulário consistente do botão ao toast. | *"Eleve sua experiência"*, *"Processado via SSE"*, subtítulo repetindo o botão. |
| **Contêineres** | Espaçamento, divisores e escala tipográfica criam hierarquia. | Card dentro de card dentro de card com mesmo `radius` e `padding`. |
| **Iconografia** | SVGs simples de traço consistente com função clara. | Emojis (`✨`, `🚀`, `🔥`, `💡`) em botões ou cabeçalhos. |
| **Unhappy Paths** | Estados vazios acionáveis, loading, erro humano e *progressive disclosure*. | Tela pensada só para o caminho feliz ou exibindo todos os painéis juntos. |
| **Piso Técnico** | WCAG 2.1 AA, `:focus-visible`, `prefers-reduced-motion`, `390px`, zero `style=`/`innerHTML`. | Contraste `< 4,5:1`, overflow no mobile ou estilo inline no HTML. |
