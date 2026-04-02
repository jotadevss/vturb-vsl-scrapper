const { extractViaRegex } = require('./lib/extractor.js');

const MOCK_HTML = `
<!DOCTYPE html>
<html>
<head>
    <title>VSL Mock</title>
</head>
<body>
    <div id="vid_643eb07f8722aa0009c99182" style="position:relative;width:100%;padding: 177.77777777777777% 0 0;">
      <script type="text/javascript" id="scr_643eb07f8722aa0009c99182">
        var s=document.createElement("script");
        s.src="https://scripts.converteai.net/19fb5ba3-0dc2-40ae-b83c-687f8580c850/players/643eb07f8722aa0009c99182/player.js";
        s.async=!0;document.head.appendChild(s);
      </script>
    </div>
</body>
</html>
`;

async function runTest() {
  console.log("Iniciando teste da Tarefa T2 (MOCK RAM)...");
  try {
    const result = await extractViaRegex('http://localhost/mock', MOCK_HTML);
    console.log("Sucesso! Resultado extraído:", result);
    if(result.accountId === '19fb5ba3-0dc2-40ae-b83c-687f8580c850' && result.mediaId === '643eb07f8722aa0009c99182') {
      console.log("Test Passed!");
    } else {
      console.log("Test Failed (IDs incorretos)");
    }
  } catch (error) {
    console.error("Erro no extrator (Teste falhou):", error.message);
  }
}

runTest();
