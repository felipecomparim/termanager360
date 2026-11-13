# TerManager360

Gerenciador de terminais para Windows 10/11 focado em agentes de IA (Claude Code, Codex CLI, opencode, Antigravity `agy`).
Ele mantém vários terminais — Git Bash, PowerShell e Prompt de Comando — e avisa quando um agente está esperando por você:

- som;
- toast do Windows clicável, que abre direto o terminal certo;
- contador vermelho no ícone da barra de tarefas e a janela piscando;
- bolinha vermelha na barra lateral e borda pulsante no modo Matrix.

## Modos

| Modo | O que mostra | Navegação |
| --- | --- | --- |
| **Explorer** | barra lateral + um terminal | `Ctrl+Tab` / `Ctrl+Shift+Tab` (ordem da lista, não MRU) |
| **Matrix** | todos os terminais lado a lado | `Ctrl+Alt+←↑→↓` entre os tiles vizinhos |

A troca de modo fica nos botões do canto superior direito. Outros atalhos:

| Atalho | Ação |
| --- | --- |
| `Ctrl+Shift+T` | novo terminal |
| `Ctrl+Shift+D` | duplicar o terminal ativo |
| `Ctrl+Shift+R` | renomear o terminal ativo |
| `Ctrl+Shift+F` | buscar no terminal |
| `Ctrl+C` com seleção / `Ctrl+Shift+C` | copiar |
| `Ctrl+V` | colar |
| clique direito | copia a seleção ou cola |

Clique direito num item da barra lateral ou no cabeçalho de um tile do Matrix abre o menu com **Renomear**, **Duplicar**, **Abrir pasta no Explorer**, **Abrir com Code**, **Abrir histórico** e **Fechar terminal**.

- **Duplicar** abre, logo abaixo do original, um terminal novo do mesmo shell e no mesmo diretório, com o buffer vazio.
- **Abrir pasta no Explorer** abre o diretório atual do terminal no Explorador de Arquivos.
- **Abrir com Code** abre o diretório atual no VS Code. Fica desabilitado se o VS Code não for encontrado (via `code` no PATH ou nas pastas de instalação padrão).
- Duplo clique no nome também renomeia, e arrastar reordena.
- Fechar um terminal pede dois cliques, porque mata o processo e o agente que estiver nele.

A lista de terminais (nome, shell, diretório), o modo e a posição da janela são restaurados ao reabrir o app. Os processos não sobrevivem ao fechamento.

### Histórico

Ao reabrir o app, os terminais voltam vazios: os processos e agentes não sobrevivem. Mas o texto que passou por eles fica salvo, e **Abrir histórico** no menu abre esse arquivo.

- **O que é salvo:** o buffer de cada terminal (até 10.000 linhas) vira um `.txt` legível em `%APPDATA%\termanager360\history\<id>.txt`. É o texto da tela, sem cores e sem códigos de controle.
- **Quando:** ao fechar o app e a cada 30 s para os terminais com saída nova. Se o app travar ou o Windows reiniciar, perde-se no máximo meio minuto.
- **Organização do arquivo:** cada vez que o app abre, ganha uma nova seção com nome, shell, pasta e datas. As anteriores ficam acima. Acima de 10 MB, as seções mais antigas são cortadas.
- **Tela cheia:** programas em tela cheia (opencode, vim) não têm rolagem; deles fica salva a tela no momento do salvamento.
- **Ao fechar o terminal:** o arquivo é apagado.
- **Segredos:** tudo o que aparece no terminal vai para o disco, inclusive tokens ou senhas exibidos na tela.

## Desenvolvimento

Requer Node ≥ 22.12 (testado com 24.18; veja `.nvmrc`). Com nvm-windows: `nvm use 24.18.0`.

```bash
npm install
npm run dev        # app com hot reload
npm test           # testes unitários (vitest)
npm run typecheck
npm run build:win  # instalador NSIS em dist/
```

Fora do app instalado, o `npm run dev` usa um perfil separado (`%APPDATA%\termanager360-dev`), então dá para rodar os dois ao mesmo tempo sem misturar as sessões.

Não é preciso Visual Studio: o `node-pty` já traz binários N-API prontos (`npmRebuild: false`).

## Configurando os agentes

O app detecta "agente esperando" por sequências de escape padrão:

| Sinal | Quem usa |
| --- | --- |
| BEL (`\a`) | `terminal_bell` do Claude, Codex em terminal desconhecido, `agy` |
| OSC 9 (`ESC]9;msg`) | Claude (`iterm2`), Codex (`osc9`), opencode |
| OSC 777 (`ESC]777;notify;título;msg`) | Claude (`ghostty`), opencode |
| OSC 7501 (status `working`, `blocked`, `done`, `error`) | Claude Code e Codex |

O **OSC 7501** dá o melhor resultado: além do alerta, mostra um indicador de "trabalhando" ao lado do nome.

A maioria dos agentes só notifica depois de configurada:

### Claude Code
Em `%USERPROFILE%\.claude\settings.json`:
```json
{ "preferredNotifChannel": "iterm2" }
```
- Isso emite OSC 9 com a mensagem. `"terminal_bell"` também funciona, mas sem mensagem.
- Sem essa configuração, o modo `auto` do Claude não reconhece o TerManager360 e não emite nada.
- O Claude só notifica quando acha que você está ausente: cerca de 6 s num pedido de permissão, ~60 s ao terminar.
- Versões recentes também usam o OSC 7501. O app responde à consulta `ESC]7501;?` automaticamente.

### Codex CLI
Em `%USERPROFILE%\.codex\config.toml`:
```toml
[tui]
notifications = true
notification_method = "osc9"
notification_condition = "always"
```
- O app já suprime o alerta quando você está olhando para aquele terminal, por isso `always` é seguro.
- O Codex também emite OSC 7501 sozinho.

### opencode
No `tui.json` da pasta de configuração do opencode:
```json
{ "attention": { "enabled": true, "notifications": true, "sound": false } }
```
- O app já define `OPENTUI_NOTIFICATION_PROTOCOL=osc9` em cada terminal; sem isso o opencode não emite nada em terminais desconhecidos.
- Use `sound: false`, porque o próprio app toca o som.

### Antigravity CLI (`agy`)
Em `%USERPROFILE%\.gemini\antigravity-cli\settings.json`:
```json
{ "notifications": "on" }
```

### Foco
O Codex e o opencode só notificam depois de receber o evento de "terminal sem foco" (`CSI O`). O app envia esse evento automaticamente aos terminais que não estão em foco quando o programa liga o relato de foco (`?1004h`).

## Detalhes técnicos

- **Stack:** Electron + React + xterm.js (WebGL) + node-pty.
- **Detecção:** fica no processo principal (`src/main/attention/SequenceScanner.ts`), então funciona mesmo com o terminal oculto.
- **ConPTY:** o app usa o `conpty.dll`/OpenConsole empacotado pelo node-pty. O conhost nativo do Windows descarta OSC escrito na entrada, o que quebraria o handshake do OSC 7501. `TM360_CONPTY_DLL=0` volta para o conhost nativo.
- **Encerramento:** ao sair, os PTYs são encerrados um por vez. Fechar vários pseudoconsoles ao mesmo tempo derrubava o processo.
- **Diretório atual:** cada shell recebe uma integração inline que informa o diretório a cada prompt:
  - PowerShell: wrapper de `prompt` emitindo OSC 9;9
  - CMD: variável `PROMPT`
  - Bash: `PROMPT_COMMAND` emitindo OSC 7

  Não há script em disco nem mudança de ExecutionPolicy.
- **Testes E2E:** `--tm360-debug` expõe `window.__tm360` (store e leitura do buffer) para testes via DevTools Protocol.

## macOS

A base é multiplataforma: node-pty usa `forkpty`, e o xterm.js e as notificações do Electron funcionam igual. O código específico de Windows está isolado em:

- `shells.ts`, que já detecta zsh e bash;
- o badge, que no Mac usa `app.dock.setBadge`;
- `setAppUserModelId`;
- `titleBarOverlay`.

### Gerar os instaladores

Execute em um Mac, com a versão de Node indicada em `.nvmrc`:

```bash
npm ci
npm run build:mac:arm64  # Apple Silicon
npm run build:mac:x64    # Intel
npm run build:mac        # ambas as arquiteturas
```

Os arquivos DMG e ZIP ficam em `dist/`, com a arquitetura no nome. O DMG deve ser aberto e o aplicativo arrastado para Applications. O hook `scripts/after-pack.cjs` verifica os binários de `node-pty` e corrige a permissão do `spawn-helper` antes da assinatura.

### GitHub Actions

O workflow `.github/workflows/build-macos.yml` gera cada arquitetura em seu runner nativo, executa os testes e verifica zsh e bash com o `node-pty` do aplicativo empacotado. Executa em pull requests, pushes para `main`/`master`, tags `v*` e manualmente. Baixe os instaladores em **Actions → Build macOS → Artifacts**; eles são mantidos por 14 dias. O workflow não cria uma GitHub Release.

Por padrão, o workflow usa assinatura ad hoc para testes, sem notarização. Isso não identifica um desenvolvedor perante o Gatekeeper; a distribuição pública precisa de assinatura Developer ID e notarização.

Para gerar uma versão assinada, configure os secrets do repositório:

| Secret | Conteúdo |
| --- | --- |
| `CSC_LINK` | Certificado **Developer ID Application** `.p12` codificado em base64 |
| `CSC_KEY_PASSWORD` | Senha do certificado |
| `APPLE_ID` | E-mail da conta Apple Developer |
| `APPLE_APP_SPECIFIC_PASSWORD` | Senha específica de aplicativo da conta Apple |
| `APPLE_TEAM_ID` | ID da equipe Apple Developer |

Execute **Run workflow** com **Sign and notarize with Apple credentials** habilitado. O job exige todos os secrets e falha se não puder assinar. Não coloque certificados ou senhas no código. Consulte a [documentação do electron-builder v26](https://www.electron.build/v26/docs/mac/) e os [runners do GitHub Actions](https://docs.github.com/en/actions/reference/runners/github-hosted-runners).

### Uso no Mac

Use `Cmd+Shift+T/D/R/F` para criar, duplicar, renomear e buscar; `Cmd+C/V` para copiar e colar. `Ctrl+C` continua disponível para interromper processos. A navegação mantém `Ctrl+Tab` / `Ctrl+Shift+Tab` e `Ctrl+Alt+setas`, pois `Cmd+Tab` pertence ao macOS.

O histórico fica em `~/Library/Application Support/termanager360/history/`. As configurações dos agentes usam `~/.claude`, `~/.codex` e `~/.gemini` em lugar de `%USERPROFILE%`.

Limitação atual: a integração automática de diretório cobre bash; no zsh, a sessão restaura a pasta inicial, mas mudanças feitas com `cd` ainda dependem de o prompt do usuário emitir OSC 7. A validação visual e das notificações deve ser feita em um Mac real.

## Linux (Linux Mint, Ubuntu, Debian)

O TerManager360 é totalmente compatível com Linux Mint e distribuições derivadas de Debian/Ubuntu. Os formatos de distribuição suportados são o pacote nativo **`.deb`** (recomendado para Linux Mint) e o executável portátil **`.AppImage`**.

### Pré-requisitos para compilar no Linux Mint

```bash
sudo apt update
sudo apt install -y build-essential libsecret-1-dev
```

Certifique-se de usar a versão do Node informada no `.nvmrc` (Node 24).

### Como gerar a dist (.deb e .AppImage)

1. **Diretamente no Linux Mint:**
   ```bash
   npm ci
   npm run build:linux          # Gera .deb, .AppImage e .tar.gz em dist/
   # ou individualmente:
   npm run build:linux:deb      # Apenas o instalador .deb
   npm run build:linux:appimage # Apenas o executável .AppImage
   ```

2. **No Windows via Docker:**
   Se tiver o Docker Desktop instalado, você pode compilar sem precisar de uma máquina Linux:
   ```bash
   npm run build:linux:docker
   ```

3. **Via GitHub Actions (CI/CD):**
   O repositório inclui o workflow `.github/workflows/build-linux.yml`. Ele compila em runner `ubuntu-24.04`, testa a inicialização nativa do PTY e gera os artefatos para download direto na aba **Actions → Build Linux (Mint / Ubuntu / Debian)**.

### Instalação no Linux Mint

- **Pacote `.deb`:**
  - Dê um duplo-clique no arquivo `TerManager360-0.1.0-linux-x64.deb` para abrir o Instalador de Pacotes do Linux Mint (GDebi) e clique em **Instalar Pacote**.
  - Ou pelo terminal:
    ```bash
    sudo dpkg -i dist/TerManager360-0.1.0-linux-x64.deb
    # Caso falte alguma dependência do sistema:
    sudo apt-get install -f
    ```
  O aplicativo será adicionado ao Menu de Aplicativos na categoria **Desenvolvimento / Utilitários**.

- **Executável `.AppImage`:**
  ```bash
  chmod +x dist/TerManager360-0.1.0-linux-x64.AppImage
  ./dist/TerManager360-0.1.0-linux-x64.AppImage
  ```

### Integração e Atalhos no Linux Mint

- **Atalhos:** `Ctrl+Shift+T` (novo terminal), `Ctrl+Shift+D` (duplicar), `Ctrl+Shift+R` (renomear), `Ctrl+Shift+F` (buscar), `Ctrl+Tab` / `Ctrl+Shift+Tab` (alternar abas), `Ctrl+Alt+setas` (navegar no modo Matrix).
- **Copiar e Colar:** `Ctrl+Shift+C` (ou selecionar texto e `Ctrl+C`), `Ctrl+Shift+V` (colar).
- **Shells:** O Bash (`/bin/bash`) é detectado como shell principal nativo do Mint, com suporte a Zsh (`/bin/zsh`) e respeito à variável de ambiente `$SHELL`.
- **Notificações:** As notificações de agentes aguardando resposta usam o daemon `libnotify` nativo do ambiente de desktop (Cinnamon, MATE ou Xfce).
- **Dados e Sessões:** As configurações e sessões ficam salvas em `~/.config/termanager360/sessions.json` e o histórico em `~/.config/termanager360/history/`.
