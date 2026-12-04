import { createHash } from 'node:crypto';

export const sha256 = (input) => createHash('sha256').update(input).digest('hex');
