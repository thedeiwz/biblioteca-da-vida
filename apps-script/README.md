# Backend Google Apps Script (`clasp`)

Esta pasta armazena o código-fonte do **Google Apps Script** vinculado à planilha **Biblioteca da vida** (arquivos `.gs` e `appsscript.json`), isolado do frontend PWA da raiz.

## O que é o `clasp`?
O **clasp** (*Command Line Apps Script Projects*) é a ferramenta oficial do Google para baixar (`clasp pull`) e enviar (`clasp push`) código do Google Apps Script pelo terminal — permitindo versionar o backend no GitHub e sincronizá-lo automaticamente.

---

## Configuração Inicial (feita 1 única vez)

### Passo 1 — Ativar a API do Google Apps Script
1. Acesse [script.google.com/home/usersettings](https://script.google.com/home/usersettings) logado na conta Google dona da planilha.
2. Ative a opção **API do Google Apps Script** (*Google Apps Script API*).

### Passo 2 — Descobrir o `Script ID` da planilha
1. Abra a planilha **Biblioteca da vida** no Google Sheets.
2. Clique no menu **Extensões → Apps Script**.
3. No menu lateral esquerdo, clique na engrenagem **Configurações do projeto**.
4. Em **IDs**, copie o **ID do script** (`Script ID`).

### Passo 3 — Fazer login no `clasp` e baixar o código atual (no seu computador)
Abra o terminal do seu computador (com Node.js 20+ instalado) na raiz do repositório e rode:

```bash
# 1. Instalar o clasp globalmente
npm install -g @google/clasp

# 2. Autorizar sua conta Google (abre o navegador)
#    IMPORTANTE: marque as caixas de permissão do Apps Script e do Google Drive
clasp login

# 3. Entrar na pasta apps-script e puxar os arquivos atuais da planilha
cd apps-script
clasp clone "COLE_AQUI_O_SEU_SCRIPT_ID"
```

Isso vai baixar seus arquivos `.gs` (ex.: `Código.gs` / `Code.gs`) e o `appsscript.json` para dentro de `apps-script/`.

> **Atenção:** Os arquivos `.clasp.json` e `~/.clasprc.json` estão no `.gitignore` para nunca vazarem sua credencial no GitHub. Envie ao GitHub apenas os arquivos `.gs` e `appsscript.json`:
> ```bash
> git add apps-script/
> git commit -m "Importar backend Google Apps Script via clasp"
> git push
> ```

### Passo 4 — Ativar o deploy automático via GitHub Actions
Para que qualquer edição feita em `apps-script/` aqui no repositório (inclusive pelo Antigravity) seja enviada automaticamente ao Google Apps Script:

1. No GitHub, abra seu repositório → **Settings → Secrets and variables → Actions → New repository secret**.
2. Cadastre os seguintes **Repository Secrets**:
   - **`CLASPRC_JSON`**: cole o conteúdo completo do arquivo `~/.clasprc.json` gerado no seu computador pelo `clasp login` (no Windows fica em `C:\Users\<SEU_USUARIO>\.clasprc.json`; no Mac/Linux em `~/.clasprc.json`).
   - **`GAS_SCRIPT_ID`**: cole o **ID do script** copiado no Passo 2.
   - **`GAS_DEPLOYMENT_ID`** *(opcional, recomendado)*: o ID da implantação Web App atual (veja abaixo como obter).

### Como descobrir o `GAS_DEPLOYMENT_ID` (para manter a mesma URL `/exec`)
- No editor do Apps Script: **Implantar → Gerenciar implantações** → copie o **ID da implantação** da versão ativa do Web App (ou rode `clasp deployments` dentro de `apps-script/`).
- Quando `GAS_DEPLOYMENT_ID` está configurado no GitHub Secrets, o workflow atualiza a **mesma URL `/exec`** automaticamente (sem precisar reconfigurar a URL no celular).
- Se você preferir deixar `GAS_DEPLOYMENT_ID` vazio, o workflow apenas envia o código (`clasp push`) para o editor do Apps Script, e você publica manualmente quando quiser em **Implantar → Gerenciar implantações → Editar (lápis) → Nova versão**.

---

## Comandos úteis do dia a dia (uso local)
Sempre rode dentro da pasta `apps-script/`:

```bash
clasp pull                                      # Baixa alterações feitas no editor online
clasp push                                      # Envia alterações locais para o editor online
clasp deployments                               # Lista implantações e IDs
clasp deploy -i <DEPLOYMENT_ID> -d "v3.x"       # Atualiza a URL /exec existente
```
