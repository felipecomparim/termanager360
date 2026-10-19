# Resumo da sessão — TerManager360

Data: 15–16/10/2026. Para retomar o trabalho numa sessão nova.

## O que foi pedido

Pedido original em `info.txt`: um gerenciador de terminais para agentes de IA, com:

- Git Bash, Prompt (cmd) e PowerShell.
- **Modo Explorer:** barra lateral com os terminais e `Ctrl+Tab` para próximo/anterior na ordem da lista (não MRU como o Alt+Tab).
- **Modo Matrix:** terminais lado a lado, como em `tiled.png`, com `Ctrl+Alt+setas` para ir ao vizinho.
- Botões de modo no canto superior direito.
- Quando um agente espera: som, notificação clicável do Windows que abre o terminal certo e número vermelho no ícone da barra de tarefas.
- Windows 10/11 agora, viabilidade para macOS no futuro.

Decisões tomadas com o usuário:

| Tema | Escolha |
| --- | --- |
| Stack | Electron + xterm.js + node-pty |
| Detecção de "esperando" | BEL, OSC 9 e OSC 777 (depois incluído OSC 7501) |
| Persistência | perfis + diretório atual |
| Agentes-alvo | opencode, agy (Antigravity CLI), Codex CLI e Claude Code |

Pedidos seguintes:

- Clique direito com **Renomear** e **Duplicar** (novo terminal do mesmo tipo logo abaixo, buffer vazio), mais a pergunta sobre onde ficam os buffers.
- **Abrir pasta no Explorer** no mesmo menu, implementado via IPC `shell:open-folder`. O main só abre diretórios, porque `shell.openPath` executaria um arquivo.
- **Abrir com Code** (`src/main/editor.ts`, IPC `editor:open`):
  - executa o `Code.exe` direto, derivado do `code.cmd` no PATH ou das pastas padrão;
  - não usa o `code.cmd`, porque um .cmd exige shell e uma pasta com `&` viraria comando;
  - o processo é desacoplado, sem as variáveis `ELECTRON_*`;
  - o item fica desabilitado se o VS Code não for encontrado.
- Histórico do buffer salvo em arquivo legível e **Abrir histórico** no menu (veja "Buffers").

## Estado atual: tudo implementado e testado

Projeto em `C:\github\termanager360`, em TypeScript com electron-vite. Versões: Electron 44, React 19, zustand 5, @xterm/xterm 6, node-pty 1.1, vitest 5 e electron-builder 26.

**Não é repositório git**; nada foi commitado.

### Ambiente

- O `node` global da máquina é v16, antigo demais.
- Use o Node 24: `export PATH="$NVM_HOME/v24.18.0:$PATH"` no bash, ou `nvm use 24.18.0`. O `.nvmrc` já aponta para 24.18.0.
- Comandos:
  ```
  npm install
  npm run dev
  npm test
  npm run typecheck
  npm run build:win   # ou: npx electron-builder --win
  ```
- O instalador sai em `dist\TerManager360 Setup 0.1.0.exe`, sem assinatura (o SmartScreen vai avisar).
- **O usuário usa o app instalado** (`%LOCALAPPDATA%\Programs\TerManager360`). As sessões dele ficam em `%APPDATA%\termanager360\sessions.json`; não apague.
- O modo dev (não empacotado) usa outro perfil, `%APPDATA%\termanager360-dev`, para não disputar o lock de instância única nem as sessões do app instalado.

### Arquitetura (arquivos principais)

**`src/main/`**

- `index.ts`:
  - janela com `titleBarOverlay`, `setAppUserModelId` e lock de instância única;
  - IPC e envio da saída em lotes;
  - tratamento dos eventos de atenção, título e diretório;
  - resposta à consulta `ESC]7501;?`;
  - salva a posição da janela;
  - encerramento gracioso: os PTYs são fechados um por vez;
  - a flag `--tm360-debug` expõe `window.__tm360`.
- `attention/SequenceScanner.ts`: parser incremental de BEL e OSC 0/2/7/9/9;9/777/7501.
- `attention/AttentionService.ts`:
  - debounce de 3 s;
  - não alerta se aquele terminal está focado com a janela em foco;
  - toast clicável, flash da janela e badge na barra de tarefas (overlay no Windows, dock no Mac).
- `pty/shells.ts`: detecção de pwsh, Windows PowerShell, cmd e Git Bash (nunca o bash do WSL), mais a integração que informa o diretório atual a cada prompt.
- `pty/PtyManager.ts`:
  - `useConptyDll` ligado por padrão; `TM360_CONPTY_DLL=0` desliga;
  - env com `TERMANAGER_TERMINAL_ID`, `TERM_PROGRAM=TerManager360` e `OPENTUI_NOTIFICATION_PROTOCOL=osc9`.
- `store/sessionStore.ts`: `sessions.json` com escrita atômica e debounce.

**`src/renderer/src/`**

- `App.tsx`: bootstrap, persistência, eventos do main e atalhos globais.
- `state/store.ts`: store zustand. Inclui `duplicateTerminal`, `duplicateName`, `renaming {id, place}` e `contextMenu`.
- `lib/terminals.ts`: instâncias xterm fora do React, copiar/colar, `CSI ?1004h` → `ESC[O` quando o terminal não está em foco.
- `components/`:
  - `TopBar`, `Sidebar`, `Workspace` (grade do Matrix), `FindBar`, `CloseButton` (dois cliques);
  - `ContextMenu` e `RenameInput`, os novos.

**Outros**

- Testes em `tests/` (SequenceScanner, matrixNav, shells, duplicateName, editor e historyStore): 49/49 passam.
- `README.md` em pt-BR: uso, atalhos, configuração de cada agente, notas técnicas e macOS.

### Atalhos

| Atalho | Ação |
| --- | --- |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | próximo / anterior |
| `Ctrl+Alt+setas` | vizinho no Matrix |
| `Ctrl+Shift+T` | novo terminal |
| `Ctrl+Shift+D` | duplicar |
| `Ctrl+Shift+R` | renomear |
| `Ctrl+Shift+F` | buscar |
| clique direito no item da lista ou no cabeçalho do tile | menu Renomear / Duplicar / Abrir pasta no Explorer / Abrir com Code / Abrir histórico / Fechar |

### Buffers

O buffer vive na memória do renderer (scrollback de 10.000 linhas). Ao reabrir, os terminais voltam vazios: os processos não sobrevivem e o buffer não é restaurado na tela.

O texto **é salvo como arquivo legível** em `%APPDATA%\termanager360\history\<id>.txt`. O usuário pediu: "na hora de voltar não precisa trazer na tela, mas salve em um arquivo legível", com salvamento a cada 30 s.

- `src/main/store/historyStore.ts`:
  - cada execução do app tem uma seção no fim do arquivo;
  - os salvamentos durante a execução reescrevem essa seção (truncate no offset inicial);
  - a próxima execução anexa uma seção nova;
  - acima de 10 MB, mantém os ~5 MB mais recentes;
  - o id é validado por regex.
- `lib/terminals.ts` `historySnapshots()`:
  - junta as linhas quebradas por wrap;
  - se o terminal está no buffer alternativo (tela cheia), anexa a tela atual;
  - a flag `dirty` evita regravar terminais sem saída nova.
- `App.tsx` `useHistory`:
  - salvamento automático a cada 30 s;
  - responde ao `history:collect`;
  - apaga o arquivo quando o terminal é fechado.
- `main/index.ts`: o evento `close` da janela faz preventDefault, pede os buffers (`history:collect` → `history:final`) e grava; há timeout de 3 s.
  - **Atenção:** `window.close()` chamado pela página não dispara o `close` do main. Os testes E2E precisam fechar com WM_CLOSE (`CloseMainWindow()` no PowerShell).
- O menu **Abrir histórico** salva o buffer atual e abre o `.txt` no aplicativo padrão (`shell.openPath`). O main só abre arquivos derivados do id.

## Configuração dos agentes (detalhes no README)

| Agente | Configuração |
| --- | --- |
| Claude Code | `"preferredNotifChannel": "iterm2"` em `~/.claude/settings.json`. Sem isso, o modo `auto` não emite nada neste terminal. |
| Codex | `[tui] notifications = true`, `notification_method = "osc9"` e `notification_condition = "always"` em `~/.codex/config.toml` |
| opencode | `"attention": { "enabled": true, "notifications": true, "sound": false }` no `tui.json`. O app já define `OPENTUI_NOTIFICATION_PROTOCOL`. |
| agy | `"notifications": "on"` em `~/.gemini/antigravity-cli/settings.json` |

## Descobertas técnicas

- **ConPTY:** o conhost nativo do Windows descarta OSC escrito na entrada, o que quebra o handshake OSC 7501 do Claude. Por isso o app usa o `conpty.dll`/OpenConsole que vem com o node-pty.
- **Encerramento:** fechar vários PTYs ao mesmo tempo no modo DLL derrubava o app às vezes. Foi corrigido fechando um por vez (8/8 encerramentos limpos).
- **zustand v5:** um seletor que retorna um array novo precisa de `useShallow`.
- **Renomear:** só pode existir um campo de edição por vez. No Matrix com a lista visível, dois campos disputavam o foco; por isso o estado guarda `place` (`'sidebar' | 'tile'`).

## Verificação feita

- E2E via DevTools Protocol, com scripts no scratchpad da sessão anterior:
  - suíte principal: 26/26, com uma falha intermitente não identificada em 1 de 3 rodadas;
  - histórico (fechar, reabrir, salvamento automático de 30 s, tela cheia, remoção ao fechar o terminal): 10/10;
  - menu de contexto, duplicar, renomear e abrir pasta: 25/25, com uma falha intermitente em 6 rodadas (o menu não estava aberto logo após duplicar), que não se repetiu em 4 rodadas instrumentadas.
- Toast com a janela minimizada: a janela voltou com o terminal certo. O clique no toast em si não foi confirmado.
- Sessões e diretórios são restaurados ao reabrir.
- O instalador gera, e a versão empacotada abre e fecha sem erro.

## Pendências

- [ ] Testar com os agentes reais (Claude, Codex, opencode e agy), incluindo o handshake OSC 7501 com o Claude.
- [ ] Usuário instalar o instalador novo (fechar o app antes) para ganhar o menu de contexto.
- [ ] Fase 2: CPU/RAM por terminal (como na imagem) e atalhos e som configuráveis.
- [ ] Fase 2: `Ctrl+Alt+setas` conflita com drivers Intel de vídeo.
- [ ] macOS: atalhos `Cmd`, assinatura e notarização.
- [ ] Opcional: `git init` e primeiro commit (só se o usuário pedir).
