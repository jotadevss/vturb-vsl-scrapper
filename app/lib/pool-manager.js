class TaskPoolManager {
    constructor(maxLimit = 16) {
        this.maxLimit = maxLimit;
        this.activeCount = 0;
        this.queue = [];
    }

    enqueue(task) {
        return new Promise((resolve, reject) => {
            this.queue.push({ task, resolve, reject });
            this.__processQueue();
        });
    }

    __processQueue() {
        if (this.activeCount >= this.maxLimit || this.queue.length === 0) {
            return;
        }

        this.activeCount++;
        const { task, resolve, reject } = this.queue.shift();

        // Engine de reentrada com strict try/finally (TSK-1.2)
        (async () => {
            try {
                const result = await task();
                resolve(result);
            } catch (error) {
                // Estratégia de Auto-Tuning contra CDN rate limiting (TSK-1.3)
                if (error && (error.status === 429 || error.statusCode === 429)) {
                    const limitAnterior = this.maxLimit;
                    this.maxLimit = Math.max(1, Math.floor(this.maxLimit / 2));
                    console.warn(`[PoolManager] Rate Limit 429 detectado! Reduzindo maxLimit de ${limitAnterior} para ${this.maxLimit}`);
                }
                reject(error);
            } finally {
                // Independente de falhas de código originárias da branch, sempre encerramos o slot ativamente.
                this.activeCount--;
                this.__processQueue();
            }
        })();
    }
}

module.exports = { TaskPoolManager };
