import { AsyncLocalStorage } from 'node:async_hooks';
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { query } from './db.js';

export const providerBaseUrl = 'https://api.deepseek.com';
export const providerModel = 'deepseek-flash';

export interface ResolvedLlmCredentials {
  apiKey: string;
  baseUrl: string;
  model: string;
  source: 'personal' | 'server';
}

const owner = new AsyncLocalStorage<string>();
export function withModelOwner<T>(userId: string, work: () => T): T {
  return owner.run(userId, work);
}
function encryptionKey() {
  if (config.mediaUploadTokenSecret.length < 32) throw new Error('服务器密钥配置不完整');
  return Buffer.from(hkdfSync('sha256', config.mediaUploadTokenSecret, '', 'innoskill/deepseek-api-key/v1', 32));
}
export async function savePersonalKey(userId: string, key: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(Buffer.from(userId));
  const ciphertext = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]);
  await query('insert into personal_deepseek_keys (user_id, sealed) values ($1,$2) on conflict (user_id) do update set sealed=excluded.sealed',
    [userId, Buffer.concat([iv, cipher.getAuthTag(), ciphertext])]);
}
export async function resolveLlmCredentials(): Promise<ResolvedLlmCredentials> {
  const userId = owner.getStore();
  if (userId) {
    const result = await query<{ sealed: Buffer }>('select sealed from personal_deepseek_keys where user_id=$1', [userId]);
    const sealed = result.rows[0]?.sealed;
    if (sealed) {
      const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), sealed.subarray(0,12));
      decipher.setAAD(Buffer.from(userId));
      decipher.setAuthTag(sealed.subarray(12,28));
      const apiKey = Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString('utf8');
      return { apiKey, baseUrl: providerBaseUrl, model: providerModel, source: 'personal' };
    }
  }
  const serverApiKey = config.llmApiKey.trim();
  if (serverApiKey) {
    return {
      apiKey: serverApiKey,
      baseUrl: config.llmBaseUrl,
      model: config.llmModel,
      source: 'server',
    };
  }
  throw new Error('请先在个人设置中配置 API Key');
}
export async function requirePersonalKey() {
  return (await resolveLlmCredentials()).apiKey;
}
