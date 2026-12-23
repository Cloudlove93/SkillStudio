import { createCipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

const TEST_SECRET = '0123456789abcdef0123456789abcdef';

function sealForUser(userId: string, apiKey: string): Buffer {
  const key = Buffer.from(
    hkdfSync('sha256', TEST_SECRET, '', 'innoskill/deepseek-api-key/v1', 32),
  );
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(userId));
  const ciphertext = Buffer.concat([
    cipher.update(apiKey, 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

async function loadPersonalKeyModule(options: {
  llmApiKey?: string;
  llmBaseUrl?: string;
  llmModel?: string;
  sealedRow?: Buffer;
}) {
  vi.resetModules();
  const query = vi.fn(async () => ({
    rows: options.sealedRow ? [{ sealed: options.sealedRow }] : [],
    rowCount: options.sealedRow ? 1 : 0,
  }));
  vi.doMock('../config.js', () => ({
    config: {
      mediaUploadTokenSecret: TEST_SECRET,
      llmApiKey: options.llmApiKey ?? '',
      llmBaseUrl: options.llmBaseUrl ?? 'https://api.deepseek.com',
      llmModel: options.llmModel ?? 'deepseek-flash',
    },
  }));
  vi.doMock('./db.js', () => ({ query }));
  const mod = await import('./personal-key.js');
  return { mod, query };
}

afterEach(() => {
  vi.resetModules();
  vi.doUnmock('../config.js');
  vi.doUnmock('./db.js');
});

describe('resolveLlmCredentials', () => {
  it('falls back to server-configured LLM credentials when no personal key is saved', async () => {
    const { mod } = await loadPersonalKeyModule({
      llmApiKey: 'server-ecnu-key',
      llmBaseUrl: 'https://chat.ecnu.edu.cn/open/api/v1',
      llmModel: 'ecnu-plus',
    });

    const resolved = await mod.withModelOwner('teacher-1', () =>
      mod.resolveLlmCredentials(),
    );
    expect(resolved).toEqual({
      apiKey: 'server-ecnu-key',
      baseUrl: 'https://chat.ecnu.edu.cn/open/api/v1',
      model: 'ecnu-plus',
      source: 'server',
    });
  });

  it('prefers the user personal DeepSeek key over the server default', async () => {
    const { mod } = await loadPersonalKeyModule({
      llmApiKey: 'server-ecnu-key',
      llmBaseUrl: 'https://chat.ecnu.edu.cn/open/api/v1',
      llmModel: 'ecnu-plus',
      sealedRow: sealForUser('teacher-1', 'sk-personal-deepseek'),
    });

    const resolved = await mod.withModelOwner('teacher-1', () =>
      mod.resolveLlmCredentials(),
    );
    expect(resolved).toEqual({
      apiKey: 'sk-personal-deepseek',
      baseUrl: mod.providerBaseUrl,
      model: mod.providerModel,
      source: 'personal',
    });
  });

  it('throws when neither personal key nor server key is configured', async () => {
    const { mod } = await loadPersonalKeyModule({ llmApiKey: '' });

    await expect(
      mod.withModelOwner('teacher-1', () => mod.resolveLlmCredentials()),
    ).rejects.toThrow('请先在个人设置中配置 API Key');
  });
});
