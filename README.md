# Full Page Screenshot

Extensão Manifest V3 para capturar páginas HTTP e HTTPS. Clique na câmera, pressione **Alt+Shift+P** ou escolha **Capturar página inteira** no menu de contexto. Mantenha a aba ativa e evite rolar ou redimensionar a janela. Ao usar o ícone ou o atalho, acompanhe o contador e a barra de progresso no canto superior direito. A página rola de baixo para cima. Pelo menu de contexto, acompanhe a porcentagem no ícone. A prévia abre ao final.

Clique na imagem para ampliar. Escolha PNG ou JPEG para salvar a parte selecionada, ou PDF para reunir todas as partes em páginas A4. Salve antes de fechar ou atualizar a prévia.

## Desenvolvimento

Em opera://extensions, ative o modo de desenvolvedor e carregue a pasta que contém manifest.json sem compactação. Se o Opera classificar a extensão como mal-intencionada, interrompa a instalação e siga o [guia de revisão](AUDITORIA.md). Não desative as proteções do navegador.

Para gerar o pacote execute `./package.ps1` no PowerShell. A extensão não requer compilação. Para o teste de integração, use Node 24 e execute na raiz do projeto

```powershell
npm install --no-save --package-lock=false playwright-core@1.63.0
npx playwright-core install chromium
node test.cjs
```

O teste usa um perfil temporário do Chromium com depuração de extensões, uma página local simulada e o manifesto original.

## Limites

A captura mede o documento no início. Páginas infinitas, conteúdo virtualizado, painéis com rolagem própria, elementos fixos e carregamento tardio podem gerar repetições ou omissões. Não expande iframes. Páginas internas e sites protegidos pelo navegador podem impedir a captura.

A captura usa uma sobreposição de 200 px em janelas com altura superior a 400 px. Limites por sessão de 160 milhões de caracteres de imagens codificadas, 180 quadros, 80 milhões de pixels e 16.384 px de largura. Imagens altas são divididas a cada 16.384 px. A memória disponível pode reduzir esses limites.

[Privacidade](PRIVACY.md) · [Licença MIT](LICENSE) · [Suporte](https://github.com/zsleinadg/full-page-screenshot/issues)

Projeto independente baseado no [trabalho de Peter Coles](https://github.com/mrcoles/full-page-screen-capture-chrome-extension), sem vínculo com o GoFullPage oficial.

## Opera Add-ons

Veja [a prévia da captura](store/02-previa.png) e [a exportação em PDF](store/03-pdf.png). Para gerar o ZIP da extensão, execute `./package.ps1` na raiz. As imagens da loja ficam em `store/`.
