import assert from 'node:assert/strict';
import test from 'node:test';
import { withTransaction } from '../../src/db/transaction.js';

function fakePool(failure, rollbackFailure) {
    const steps = [];
    const client = {
        async query(sql) {
            steps.push(sql);
            if (sql === failure) throw new Error(sql);
            if (sql === 'ROLLBACK' && rollbackFailure) throw rollbackFailure;
        },
        release(error) { steps.push(['release', error?.message]); },
    };
    return { pool: { async connect() { return client; } }, client, steps };
}

test('usa un solo cliente, confirma y libera', async () => {
    const { pool, client, steps } = fakePool();
    const result = await withTransaction(pool, async (transaction) => {
        assert.equal(transaction, client);
        await transaction.query('SELECT $1', [1]);
        return 1;
    });
    assert.equal(result, 1);
    assert.deepEqual(steps, ['BEGIN', 'SELECT $1', 'COMMIT', ['release', undefined]]);
});

test('revierte y libera si falla el trabajo', async () => {
    const { pool, steps } = fakePool('SELECT $1');
    await assert.rejects(withTransaction(pool, (client) => client.query('SELECT $1', [1])));
    assert.deepEqual(steps, ['BEGIN', 'SELECT $1', 'ROLLBACK', ['release', undefined]]);
});

test('descarta una conexión con BEGIN o ROLLBACK fallido', async () => {
    const failedBegin = fakePool('BEGIN');
    await assert.rejects(withTransaction(failedBegin.pool, () => assert.fail()));
    assert.deepEqual(failedBegin.steps, ['BEGIN', ['release', 'BEGIN']]);

    const failedRollback = fakePool('COMMIT', new Error('rollback'));
    await assert.rejects(withTransaction(failedRollback.pool, () => {}), AggregateError);
    assert.deepEqual(failedRollback.steps, ['BEGIN', 'COMMIT', 'ROLLBACK', ['release', 'rollback']]);
});
