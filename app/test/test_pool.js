const { TaskPoolManager } = require('./lib/pool-manager');

async function runTest() {
    console.log('Iniciando teste do Auto-Tuning contra 429 (Limite Inicial 16)');
    const pool = new TaskPoolManager(16);
    
    const criarTask = (id, originDelay, deveReter429) => {
        return async () => {
            console.log(`[Task ${id}] Iniciada. Concorrentes agora: ${pool.activeCount} (Max: ${pool.maxLimit})`);
            
            await new Promise(r => setTimeout(r, originDelay));
            
            if (deveReter429) {
                const err = new Error(`Origin server trigger 429`);
                err.status = 429;
                throw err;
            }

            return id;
        };
    };

    const promises = [];
    
    // Vamos agendar 14 tasks de uma vez
    for (let i = 1; i <= 14; i++) {
        // A task 5 vai receber um 429 logo no começo
        let darBlock = (i === 5);
        promises.push(pool.enqueue(criarTask(i, 300, darBlock)));
    }
    
    await Promise.allSettled(promises);

    if (pool.maxLimit !== 8) {
        console.error(`FALHOU: maxLimit final deveria ser 8. Valor atual: ${pool.maxLimit}`);
        process.exit(1);
    }
    
    console.log(`SUCESSO: Auto-Tuning abaixou maxLimit para ${pool.maxLimit}. Prevenção validada!`);
}

runTest().catch(console.error);
