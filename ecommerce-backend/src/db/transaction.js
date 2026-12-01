export async function withTransaction(pool, work) {
    const client = await pool.connect();
    let connectionError;
    try {
        try {
            await client.query('BEGIN');
        } catch (error) {
            connectionError = error;
            throw error;
        }
        try {
            const result = await work(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                connectionError = rollbackError;
                throw new AggregateError([error, rollbackError], 'Falló la transacción y su reversión.');
            }
            throw error;
        }
    } finally {
        client.release(connectionError);
    }
}
