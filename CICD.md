# Esteira de CI/CD e Troca de Dev para Prod — SHIMA

> **TUTORIAL RÁPIDO — COMO TROCAR O DEPLOY AUTOMÁTICO DE DEV (`frontend-dev` / `backend-dev`) PARA PRODUÇÃO (`main` / `backend`):**
> Hoje a esteira faz deploy automático na VPS quando **`frontend-dev`** (Frontend) ou **`backend-dev`** (Backend) são atualizadas. Quando o sistema sair de desenvolvimento e você quiser que apenas os merges para **`main`** (Frontend) e **`backend`** (Backend) subam para a VPS, siga os **3 passos** abaixo:
>
> 1. **Frontend (`frontend-dev` → `main`):**
>    - Faça o merge (ou Pull Request) da branch `frontend-dev` para a branch **`main`**.
>    - No arquivo `.github/workflows/deploy-frontend.yml` (na branch `main`), altere **1 linha** no gatilho `on.push.branches`:
>      troque `- frontend-dev` por **`- main`**.
>    - **ATENÇÃO (obrigatório):** também edite (ou remova o gatilho `push` de `frontend-dev` no) `.github/workflows/deploy-frontend.yml` da própria branch `frontend-dev` trocando `- frontend-dev` por `- main`. Como o GitHub Actions executa o workflow da branch que recebeu o push, se `frontend-dev` ainda mantiver `- frontend-dev`, um push futuro em dev continuará enviando código de teste para a VPS de produção!
> 2. **Backend (`backend-dev` → `backend`):**
>    - Faça o merge (ou Pull Request) da branch `backend-dev` para a branch **`backend`** (que é a branch principal/`main` do backend).
>    - No arquivo `.github/workflows/deploy-backend.yml` (na branch `backend`), altere **1 linha** no gatilho `on.push.branches`:
>      troque `- backend-dev` por **`- backend`**.
>    - **ATENÇÃO (obrigatório):** também atualize `.github/workflows/deploy-backend.yml` na branch `backend-dev` (trocando `- backend-dev` por `- backend`) para impedir que novos commits em dev disparem deploy em produção.
>    - Confira na VPS se `/opt/SHIMA/.env` está com `APP_ENV=production` e `NODE_ENV=production` (sem `ENABLE_SWAGGER=true`).
> 3. **O que a VPS faz sozinha na virada:**
>    - Você **não precisa entrar na VPS por SSH para trocar de branch**: assim que o primeiro deploy rodar a partir da branch `main` (Frontend) ou `backend` (Backend), os scripts de deploy (`deploy-frontend-vps.sh` e `deploy-backend-vps.sh`) automaticamente fazem `git fetch`, trocam a pasta `/opt/Front/SHIMA` para `main` e `/opt/SHIMA` para `backend`, preservando intactos o `.env`, o banco MySQL, as imagens enviadas e a sessão do WhatsApp Web.
>    - Após o primeiro deploy de produção, acompanhe a aba **Actions** no GitHub para confirmar `test` e `deploy` verdes e confira `https://shimaoriental.tech` e `https://api.shimaoriental.tech/health`.

---

## 1. Como funciona a esteira de CI/CD

A esteira é dividida em duas fases automáticas executadas no **GitHub Actions** a cada `git push` (ou disparo manual via `workflow_dispatch`):

1. **CI — Integração Contínua (Job `test`):**
   - Antes de encostar na VPS, o GitHub sobe uma máquina limpa (`ubuntu-latest`) com **Node.js 22**.
   - No **Backend** (`.github/workflows/deploy-backend.yml`), sobe um container temporário de **MySQL 8.4**, gera segredos efêmeros só para o teste, aplica `db:migrate` + `db:seed:all` e executa toda a suíte `npm run test` (API, Bot WhatsApp, Não-Regressão, Validação de Input, Hardening de Segurança, CI/CD e CLI).
   - No **Frontend** (`.github/workflows/deploy-frontend.yml`), valida a sintaxe de todos os scripts (`node --check app.js js/*.js`) e executa `npm test` (Integração, Não-Regressão, Segurança/Anti-XSS e CI/CD).
   - **Trava absoluta:** se **qualquer** teste falhar, o job `deploy` **não é executado** (`needs: [test]`), mantendo a VPS 100% protegida.

2. **CD — Entrega/Deploy Contínuo (Job `deploy`):**
   - Somente após 100% dos testes passarem, o GitHub Actions valida os segredos de acesso e abre uma conexão **SSH autenticada** com chave privada dedicada (`VPS_SSH_KEY`) e impressão digital verificada (`VPS_HOST_KEY` em `known_hosts` com `StrictHostKeyChecking=yes`).
   - O runner envia o script oficial de deploy (`scripts/deploy-backend-vps.sh` ou `deploy/deploy-frontend-vps.sh`) diretamente para a VPS, controla concorrência (`cancel-in-progress: false`, evitando dois deploys simultâneos atropelarem um ao outro) e limpa a chave temporária do runner ao final.

```mermaid
flowchart TD
    A["git push em backend-dev / frontend-dev\n(ou backend / main após virar p/ prod)"] --> B["GitHub Actions: Job test (CI)"]
    B -->|"Backend: MySQL 8.4 + migrate + seed + npm run test\nFrontend: node --check + npm test"| C{"Todos os testes\npassaram?"}
    C -->|"Não"| D["Pipeline falha e PARA\nVPS intacta (zero impacto)"]
    C -->|"Sim"| E["GitHub Actions: Job deploy (CD)\nSSH com known_hosts verificados"]
    E --> F{"Repositório?"}
    F -->|"Backend (/opt/SHIMA)"| G["git fetch & checkout preservando .env\nBackup MySQL se houver nova migration"]
    G --> H["migrate + rebuild inteligente\n(api sempre; bot só se mudou; caddy só se mudou)"]
    H --> I["Healthcheck shima-api + /health\n+ Smoke test (verificar-vps.sh)"]
    F -->|"Frontend (/opt/Front/SHIMA)"| J["git fetch & checkout zero-downtime\n(Caddy serve :ro sem restart)"]
    J --> K["Smoke test (verificar-vps.sh)"]
    I --> L{"Tudo OK?"}
    K --> L
    L -->|"Sim"| M["Deploy concluído (Verde)"]
    L -->|"Não"| N["Rollback automático para o commit anterior\n+ Pipeline falha alertando no GitHub"]
```

---

## 2. Comportamento inteligente na VPS

### 2.1 Backend (`scripts/deploy-backend-vps.sh` em `/opt/SHIMA`)

- **Nunca apaga `.env` nem volumes Docker:** não usa `git clean -fdx` nem `docker compose down -v`. As variáveis de produção, o banco (`mysql-data`), os uploads (`uploads_data`), os certificados TLS (`caddy_data`) e a sessão do WhatsApp (`wwebjs_auth`) permanecem preservados.
- **Backup automático pré-migration:** sempre que o commit novo inclui arquivos em `src/migrations/`, o script roda `scripts/backup-mysql.sh` **antes** de rodar o container `migrate`. Se o backup falhar, o deploy é abortado antes de tocar no banco e o código volta ao commit anterior.
- **Rebuild seletivo para manter o WhatsApp Web online:**

| Arquivos alterados no commit | O que a esteira faz na VPS |
|---|---|
| Rotas, controllers, services, middlewares, docs, testes (`src/routes/*`, `src/controller/*`, etc.) | Roda `migrate`, reconstrói e reinicia **apenas** `api` (`shima-bot` continua conectado sem perder sessão nem gerar QR Code). |
| Nova migration em `src/migrations/*` | Executa **backup MySQL** → constrói/executa `migrate` → atualiza `api`. |
| Código/config do Bot (`Dockerfile.bot`, `package.json`, `package-lock.json`, `docker-compose.yml`, `src/botApp.js`, `src/botServer.js`, `src/cfg/whatsappWeb.js`, `src/cfg/botInternalAuth.js`, `src/cfg/validateEnv.js`, `src/cfg/secretValidation.js`, `src/cfg/dbAppAuth.js`, `src/config/*`, `src/models/*`, `scripts/bot-entrypoint.sh`) | Reconstrói e reinicia `bot` (`aguardar_container_healthy shima-bot`) além de `migrate` e `api`. |
| Proxy ou Compose (`Caddyfile`, `docker-compose.yml`) | Garante container `caddy` atualizado, recarrega a configuração (`caddy reload`) e valida `shima-proxy`. |

- **Validação pós-deploy e Rollback automático:** após subir os containers, verifica `docker inspect` (`healthy`), consulta `http://127.0.0.1:3000/health` e executa `/opt/Front/SHIMA/deploy/verificar-vps.sh` (TLS, redirects `301`/`302`, CSP, CORS e bloqueios `404`). Se qualquer verificação falhar, o script restaura automaticamente o commit Git anterior, sobe novamente os containers anteriores e encerra com código `1` para avisar no GitHub Actions.

### 2.2 Frontend (`deploy/deploy-frontend-vps.sh` em `/opt/Front/SHIMA`)

- Como o container `shima-proxy` (Caddy) monta `/opt/Front/SHIMA` em modo somente-leitura (`:ro`) e envia `Cache-Control: no-cache` para HTML/CSS/JS, o deploy apenas valida `DEPLOY_BRANCH` (`frontend-dev` ou `main`), atualiza o working tree preservando arquivos locais não rastreados, confirma `html/index.html` e `app.js` e executa `deploy/verificar-vps.sh`.
- Se o smoke test falhar, reverte imediatamente o código para o commit anterior (`rollback`) e falha o job no GitHub.

---

## 3. Configuração inicial única (VPS + GitHub)

Execute estes passos **apenas uma vez** para ativar a esteira automática na VPS:

### 3.1 Preparar o usuário e a chave SSH na VPS

1. **Crie uma chave SSH dedicada para o GitHub Actions** (no seu computador local ou na própria VPS, **sem passphrase** para uso automatizado):
   ```bash
   ssh-keygen -t ed25519 -C "github-actions-shima" -f ~/.ssh/shima_cicd -N ""
   ```
2. **Autorize a chave pública na VPS** (adicione o conteúdo de `~/.ssh/shima_cicd.pub` em `~/.ssh/authorized_keys` do usuário de deploy na VPS, ex.: `deploy` ou `ubuntu`):
   ```bash
   cat ~/.ssh/shima_cicd.pub | ssh <usuario>@<ip-da-vps> "mkdir -p ~/.ssh && chmod 700 ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys"
   ```
3. **Permita ao usuário de deploy usar Docker e acessar `/opt/SHIMA` e `/opt/Front/SHIMA`:**
   ```bash
   sudo usermod -aG docker <usuario>
   sudo chown -R root:root /opt/SHIMA /opt/Front/SHIMA
   ```
   > **Importante:** certifique-se de que `/opt/SHIMA` e `/opt/Front/SHIMA` sejam clones Git reais (`git status` funcionando) apontando para `origin` (`https://github.com/anabarcelss/SHIMA.git`) e que `/opt/SHIMA/.env` já esteja preenchido na VPS.
4. **Capture a impressão digital pública do servidor (`VPS_HOST_KEY`)** para evitar ataques MITM (nunca desative a verificação de host). Use **exatamente o mesmo IP ou domínio** que será colocado em `VPS_HOST` (e a mesma porta SSH, se não for `22`):
   ```bash
   ssh-keyscan -p 22 -t ed25519,ecdsa,rsa <IP_OU_HOST_DA_VPS>
   ```
   > **Atenção:** **não** cole aqui o conteúdo de `~/.ssh/shima_cicd.pub` (que é a chave do usuário). Cole a saída completa do `ssh-keyscan` acima, onde cada linha começa com o IP/host (ex.: `187.77.243.139 ssh-ed25519 AAAA...`). Se preferir hashear o IP, adicione `-H` no comando.

### 3.2 Configurar Secrets e Variables no GitHub

No repositório **`anabarcelss/SHIMA`** no GitHub, acesse **Settings → Secrets and variables → Actions**:

#### Secrets obrigatórios (`New repository secret`)

| Secret | Valor | Exemplo |
|---|---|---|
| `VPS_HOST` | IP público ou domínio SSH da VPS | `187.77.243.139` |
| `VPS_USER` | Usuário SSH na VPS com permissão no Docker e em `/opt/SHIMA*` | `deploy` (ou `root`) |
| `VPS_SSH_KEY` | Conteúdo completo da chave privada `~/.ssh/shima_cicd` (`-----BEGIN OPENSSH PRIVATE KEY----- ...`) | *(cole o conteúdo inteiro)* |
| `VPS_HOST_KEY` | Saída completa de `ssh-keyscan -p <porta> -t ed25519,ecdsa,rsa <VPS_HOST>` (**nunca** `shima_cicd.pub`) | `187.77.243.139 ssh-ed25519 AAAA...` |

#### Secrets/Variables opcionais

| Tipo | Nome | Padrão se omitido | Quando definir |
|---|---|---|---|
| Secret | `VPS_PORT` | `22` | Se a porta SSH da VPS não for a `22` |
| Variable | `VPS_BACKEND_DIR` | `/opt/SHIMA` | Se o backend ficar em outro caminho na VPS |
| Variable | `VPS_FRONTEND_DIR` | `/opt/Front/SHIMA` | Se o frontend ficar em outro caminho na VPS |

> **Dica de segurança:** após cadastrar `VPS_SSH_KEY` nos Secrets do GitHub, você pode apagar o arquivo privado `~/.ssh/shima_cicd` da sua máquina pessoal (mantenha apenas a chave pública no `authorized_keys` da VPS).

---

## 4. Disparo manual, Testes locais da esteira e Diagnóstico

### Disparo manual pelo GitHub (`workflow_dispatch`)
1. Abra o repositório no GitHub → aba **Actions**.
2. Selecione **CI/CD — Backend SHIMA (VPS)** ou **CI/CD — Frontend SHIMA (VPS)**.
3. Clique em **Run workflow**, escolha a branch permitida e confirme.

### Rodar os testes da esteira localmente
- **No Backend:** `npm run test:cicd` (também incluso em `npm run test` completo).
- **No Frontend:** `npm run test:cicd` (também incluso em `npm test` completo).

### Diagnóstico rápido (Troubleshooting)

| Sintoma | Causa provável e como resolver |
|---|---|
| `Secret obrigatório 'VPS_HOST_KEY' não configurado`, `VPS_HOST_KEY não contém chave válida` ou `Host key verification failed` | Confira se `VPS_HOST` tem o mesmo IP/domínio passado ao `ssh-keyscan` (e se `VPS_PORT` bate com `-p`). Gere novamente com `ssh-keyscan -p <porta> -t ed25519,ecdsa,rsa <VPS_HOST>` (sem colar `shima_cicd.pub`) e atualize o secret `VPS_HOST_KEY` no GitHub. |
| `Permission denied` ao executar `docker compose` na VPS | O usuário `VPS_USER` não está no grupo `docker`. Na VPS, rode `sudo usermod -aG docker <usuario>`. |
| `DEPLOY_BRANCH inválida ou ausente` | O script bloqueia qualquer branch fora de `backend-dev`/`backend` (backend) ou `frontend-dev`/`main` (frontend) por segurança. |
| Deploy falhou e fez rollback automático | Abra os logs do step de deploy no GitHub Actions para ver se o erro foi no `migrate`, no healthcheck (`/health`) ou no `verificar-vps.sh`. A versão anterior já foi restaurada na VPS; se o erro foi em uma migration parcial, restaure o backup pré-migration gerado automaticamente em `/opt/SHIMA/backups/` com `npm run db:restore -- ./backups/<arquivo>.sql.gz`. |
| Erro `Git` de permissão local na VPS (`dubious ownership`) | Na VPS, alinhe o dono da pasta com `sudo chown -R <usuario>:<usuario> /opt/SHIMA /opt/Front/SHIMA`. |
