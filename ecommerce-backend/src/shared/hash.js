import { createHash } from 'node:crypto';

export const sha256 = (input) => createHash('sha256').update(input).digest('hex');
export const md5Base64 = (input) => createHash('md5').update(input).digest('base64');
