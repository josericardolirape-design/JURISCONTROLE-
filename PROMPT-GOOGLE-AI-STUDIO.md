# PROMPT PARA GOOGLE AI STUDIO — JURISCONTROLE

Cole este prompt no Google AI Studio no projeto/repo correto:

**Repo alvo (público):** https://github.com/josericardolirape-design/JURISCONTROLE-.git  
**Branch:** main

---

## PROMPT (copiar daqui para baixo)

Você está no projeto do repositório público https://github.com/josericardolirape-design/JURISCONTROLE-.git (branch main). Este é o projeto JURISCONTROLE (gestão jurídica: clientes, processos, honorários, documentos, áudios, Google Drive). 

Objetivo: aplicar melhorias de MEMÓRIA e SEGURANÇA sem mudar regras de negócio. Depois validar build e fazer commit + push para o GitHub.

### 1) Segurança / privacidade (src/lib/firebase.ts)
- Remover/redigir PII dos logs em `handleFirestoreError`: NÃO registrar email, uid real ou provider email em texto claro no console. Manter apenas contexto útil (operationType, path, mensagem/código do erro, emailVerified/isAnonymous quando necessário, sem dados pessoais).
- Remover a chamada automática `void testConnection();` no load do módulo (ou proteger por flag de debug). Não fazer leitura desnecessária em `/test/connection`.
- Não solicitar escopo do Google Drive no login inicial por padrão. Remover `addScope(drive.file)` do `googleProvider` usado no login. O escopo do Drive deve ser pedido somente em `authorizeGoogleDrive()` quando o usuário for usar o recurso do Drive.
- Manter o token de acesso do Drive apenas em memória (não persistir em localStorage/sessionStorage).
- Preservar o fluxo de login com tratamento de erros já existente.

### 2) Endurecimento HTML (index.html)
- Adicionar `<meta http-equiv="Content-Security-Policy" ...>` compatível com Vite + Firebase Auth/Firestore + Google Fonts + Google APIs/Drive + workers/blob/wasm (sem quebrar o app).
- CSP sugerida (ajuste o mínimo necessário se algo bloquear):
  - default-src 'self';
  - base-uri 'self';
  - object-src 'none';
  - script-src 'self' 'wasm-unsafe-eval' blob:;
  - style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
  - font-src 'self' https://fonts.gstatic.com data:;
  - img-src 'self' data: blob: https:;
  - connect-src 'self' https://*.googleapis.com https://*.google.com https://*.gstatic.com https://firestore.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com wss://*.firebaseio.com https://www.gstatic.com;
  - frame-src https://accounts.google.com https://*.firebaseapp.com https://*.google.com;
  - worker-src 'self' blob:;
  - manifest-src 'self';
- Adicionar `<meta name="referrer" content="strict-origin-when-cross-origin" />`.
- Não quebrar login Google, Firestore, Google Drive e carregamento de fontes.

### 3) Memória / arquivos (uploads, scanner, áudio, documentos)
Arquivos prováveis: src/services/documentService.ts, src/services/driveService.ts, src/services/docStore.ts, src/services/audioStore.ts, src/components/DocumentScannerModal.tsx, src/components/CaseDocumentsPanel.tsx, src/components/CaseAudioPanel.tsx, src/lib/fileFormats.ts e relacionados.
- Antes de processar/upload/preview, validar tamanho máximo e tipo MIME/extensão permitida. Rejeitar arquivo grande com mensagem clara (ex.: limite seguro 10–20 MB para OCR/preview, conforme o fluxo).
- Para previews locais, usar `URL.createObjectURL(blob)` e SEMPRE chamar `URL.revokeObjectURL()` ao trocar arquivo, fechar modal ou desmontar componente.
- Não manter base64 grande duplicado em estado React quando já existir blob/IndexedDB/Drive.
- Não carregar arquivos inteiros desnecessariamente mais de uma vez; liberar referências após uso.
- No upload para Drive, manter fluxo funcional mas evitar retenção desnecessária de blobs em memória.

### 4) Listeners / vazamento de memória
- Revisar todos os `onSnapshot`, timers, event listeners e `useEffect` em App.tsx e componentes/painéis (casos, parcelas, notas, documentos, áudios, textos, clientes).
- Garantir cleanup: unsubscribe do Firestore, `clearInterval/clearTimeout`, remover event listeners e revogar object URLs no retorno do `useEffect`.
- Garantir que listeners usem sempre filtro por dono: `where("ownerId", "==", auth.currentUser.uid)`.

### 5) IndexedDB local (docStore/audioStore)
- Manter blobs locais no IndexedDB (não no Firestore).
- Onde houver operações em lote, evitar abrir/fechar o banco desnecessariamente por item quando possível (batch na mesma transação).
- Não quebrar funcionamento offline/local.

### 6) Firestore Rules (firestore.rules)
- NÃO afrouxar regras.
- Manter default deny, exigência de e-mail verificado (`isSignedIn()`), ownerId, hasAll/hasOnly e limites.
- Só ajustar se houver correção defensiva sem ampliar acesso (ex.: manter validações e consistência). Não remover checks de autenticação/dono.

### 7) Qualidade
- Não mudar nomes de coleções/campos existentes sem necessidade.
- Não quebrar login Google, cadastro de caso, parcelas, documentos, áudio, Drive e PWA.
- Código claro e compatível com o projeto atual.

## Validação antes do push
Executar:
- npm install
- npm run lint
- npm run build

Testar manualmente:
- Login Google
- Abrir/listar casos
- Criar/editar caso
- Documento upload/preview
- Áudio gravar/ouvir
- Conectar Google Drive (somente quando usar recurso)
- PWA abre sem erros críticos

## Git (somente após build ok)
git status
git add -A
git commit -m "hardening: memoria e seguranca (auth, csp, uploads, listeners)"
git push origin main

Repo: https://github.com/josericardolirape-design/JURISCONTROLE-.git

Se houver erro de CSP bloqueando Firebase/Google/Fonts, ajuste a CSP para o mínimo necessário e rode build novamente.
