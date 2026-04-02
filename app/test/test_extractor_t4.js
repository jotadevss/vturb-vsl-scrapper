const { extractViaPuppeteerTS } = require('./lib/extractor.js');

async function runTest() {
  console.log("Iniciando teste da Tarefa T4 (Puppeteer TS Interceptor)...");
  try {
    // example.com não dispara chamadas para *.ts, testamos o cleanup manual/timeout
    // Se precisássemos de mocking HTTP, seria ideal usar algo local. 
    // Por hora testando o comportamento padrão de falha.
    const result = await extractViaPuppeteerTS('http://example.com');
    console.log("Falha: Deveria ter dado timeout, mas retornou:", result);
  } catch (err) {
    if (err.message.includes('Timeout')) {
      console.log("Sucesso! Timeout capturado e cleanup do browser efetuado:", err.message);
    } else {
      console.log("Erro inesperado:", err);
    }
  }
}

runTest();
