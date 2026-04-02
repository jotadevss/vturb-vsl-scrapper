const { extractViaPuppeteerJSON } = require('./lib/extractor.js');

async function runTest() {
  console.log("Iniciando teste da Tarefa T3 (Timeout fallback)...");
  try {
    // example.com não vai disparar POST requests para vturb.net/x
    const result = await extractViaPuppeteerJSON('http://example.com');
    console.log("Falha: Deveria ter dado timeout, mas retornou:", result);
  } catch (err) {
    if (err.message.includes('Timeout')) {
      console.log("Sucesso! Timeout capturado como esperado:", err.message);
    } else {
      console.log("Erro inesperado:", err);
    }
  }
}

runTest();
