import assert from 'node:assert/strict';
import test from 'node:test';
import { mayReferenceImage } from '../../src/modules/imagenes/image.reference.js';

const bucket = 'demo-storage.appspot.com';
const object = 'productos/25/3b793539-9d9d-493d-b283-db6396935e73';
const encoded = encodeURIComponent(object);
const generation = '9007199254741002';
const matches = (value) => mayReferenceImage(value, bucket, object, generation);

test('referencias de Storage equivalentes y generaciones ambiguas protegen el archivo', () => {
    for (const url of [
        `gs://${bucket}/${object}#${generation}`,
        `gs://${bucket}/${encoded}?generation=${generation}`,
        `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encoded}?alt=media`,
        `https://firebasestorage.googleapis.com/b/${bucket}/o/${encoded}?generation=42`,
        `https://storage.googleapis.com/download/storage/v1/b/${bucket}/o/${encoded}?generation=${generation}&alt=media`,
        `https://www.googleapis.com/storage/v1/b/${bucket}/o/${encoded}?generation=0${generation}`,
        `https://storage.googleapis.com/${bucket}/${object}#9007199254741003`,
        `https://storage.googleapis.com/${bucket}/a/%2e%2e/${object}`,
        `https://STORAGE.GOOGLEAPIS.COM.:443/${bucket}/${object}`,
        `https://${bucket}.storage.googleapis.com/${object}?generation=malformada`,
        `https://storage.cloud.google.com/${bucket}/${object}?generation=42&generation=43`,
    ]) assert.equal(matches(url), true, url);
});

test('identidades distintas, hosts no reconocidos y codificación inválida quedan excluidos', () => {
    for (const url of [
        `gs://otro-bucket/${object}#${generation}`,
        `gs://${bucket}/${object}#9007199254741003`,
        `gs://${bucket}/${object}0#${generation}`,
        `https://storage.googleapis.com/${bucket}/${object}?generation=9007199254741003`,
        `https://storage.googleapis.com/${bucket}/${encodeURIComponent(encoded)}`,
        `https://storage.googleapis.com/${bucket}/${object}%zz`,
        `https://storage.googleapis.com.ejemplo.invalid/${bucket}/${object}`,
        `https://storage.googleapis.com@ejemplo.invalid/${bucket}/${object}`,
        `http://storage.googleapis.com/${bucket}/${object}`,
        `https://storage.googleapis.com:444/${bucket}/${object}`,
    ]) assert.equal(matches(url), false, url);
});
