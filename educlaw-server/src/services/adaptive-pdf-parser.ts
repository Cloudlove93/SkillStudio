import { constants as bufferConstants } from 'node:buffer';
import { spawn } from 'node:child_process';
import { dirname, isAbsolute } from 'node:path';
import type { AdaptiveMaterial } from '@educlaw/shared';

type PdfEvidence = Required<Pick<AdaptiveMaterial, 'content' | 'location'>>;
export type AdaptivePdfParser = (
  pdf: Buffer,
  signal: AbortSignal,
) => Promise<PdfEvidence[]>;

const errors = {
  type: [415, 'ADAPTIVE_PDF_TYPE', '请选择 PDF 文件。'],
  size: [
    413,
    'ADAPTIVE_PDF_SIZE',
    'PDF 超出 25 MB 上传上限，请拆分后重新上传。',
  ],
  invalid: [
    422,
    'ADAPTIVE_PDF_INVALID',
    '无法读取这份 PDF，请检查文件是否损坏。',
  ],
  encrypted: [
    422,
    'ADAPTIVE_PDF_ENCRYPTED',
    '这份 PDF 需要密码，请提供解锁后的文件。',
  ],
  empty: [
    422,
    'ADAPTIVE_PDF_EMPTY',
    '没有识别出可读文字，请上传更清晰的 PDF 或粘贴文字。',
  ],
  pages: [
    413,
    'ADAPTIVE_PDF_PAGES',
    'PDF 页数超出当前环境的处理上限，请拆分后重新上传。',
  ],
  dimensions: [
    413,
    'ADAPTIVE_PDF_DIMENSIONS',
    'PDF 有超大页面，请缩小页面后重新上传。',
  ],
  partial: [
    422,
    'ADAPTIVE_PDF_PARTIAL',
    '部分 PDF 页面无法完整读取，请拆分或重新导出后上传。',
  ],
  output: [
    413,
    'ADAPTIVE_PDF_OUTPUT',
    'PDF 识别出的内容过多，请拆分后重新上传。',
  ],
  busy: [
    429,
    'ADAPTIVE_PDF_BUSY',
    'PDF 识别服务正在处理其他文件，请稍后重试。',
  ],
  unavailable: [
    503,
    'ADAPTIVE_PDF_UNAVAILABLE',
    '当前环境未启用 PDF 识别，可以粘贴文字或上传其他材料。',
  ],
  timeout: [
    504,
    'ADAPTIVE_PDF_TIMEOUT',
    'PDF 识别超时，请重试或拆分后重新上传。',
  ],
  failed: [503, 'ADAPTIVE_PDF_FAILED', 'PDF 识别服务暂时不可用，请稍后重试。'],
} as const;

export class AdaptivePdfError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(reason: keyof typeof errors) {
    const [status, code, message] = errors[reason];
    super(message);
    this.status = status;
    this.code = code;
  }
}

const subprocessEnvAllowlist = [
  'PATH',
  'SYSTEMROOT',
  'WINDIR',
  'TEMP',
  'TMP',
  'TMPDIR',
  'LOCALAPPDATA',
  'USERPROFILE',
  'HOMEDRIVE',
  'HOMEPATH',
];

function positiveInteger(
  input: string | undefined,
  max = Number.MAX_SAFE_INTEGER,
) {
  const result = Number(input);
  return Number.isSafeInteger(result) && result > 0 && result <= max
    ? result
    : undefined;
}

function isEvidence(value: unknown): value is PdfEvidence {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'location' in value &&
    typeof value.location === 'string' &&
    value.location.trim() &&
    'content' in value &&
    typeof value.content === 'string' &&
    value.content.trim(),
  );
}

function decodeEvidence(stdout: Buffer): PdfEvidence[] {
  const result: unknown = JSON.parse(stdout.toString('utf8'));
  if (result && typeof result === 'object') {
    if ('error' in result) {
      switch (result.error) {
        case 'invalid':
        case 'encrypted':
        case 'empty':
        case 'pages':
        case 'dimensions':
        case 'partial':
          throw new AdaptivePdfError(result.error);
      }
    }
    if (
      'evidence' in result &&
      Array.isArray(result.evidence) &&
      result.evidence.length > 0 &&
      result.evidence.every(isEvidence)
    ) {
      return result.evidence.map(({ location, content }) => ({
        location,
        content,
      }));
    }
  }
  throw new AdaptivePdfError('failed');
}

export function createAdaptivePdfParser(
  env: NodeJS.ProcessEnv = process.env,
): AdaptivePdfParser {
  const python = env.ADAPTIVE_PDF_PYTHON?.trim();
  const script = env.ADAPTIVE_PDF_SCRIPT?.trim();
  const artifacts = env.ADAPTIVE_PDF_ARTIFACTS?.trim();
  const threads = positiveInteger(env.ADAPTIVE_PDF_THREADS, 16) ?? 2;
  const timeoutMs =
    positiveInteger(env.ADAPTIVE_PDF_TIMEOUT_MS, 600_000) ?? 50_000;
  const maxPages = positiveInteger(env.ADAPTIVE_PDF_MAX_PAGES);
  const maxOutputBytes =
    positiveInteger(
      env.ADAPTIVE_PDF_MAX_OUTPUT_BYTES,
      bufferConstants.MAX_LENGTH,
    ) ?? 512 * 1024;
  const childEnv: NodeJS.ProcessEnv = Object.fromEntries(
    subprocessEnvAllowlist.map((name) => [name, env[name]]),
  );
  Object.assign(childEnv, {
    OMP_NUM_THREADS: String(threads),
    MKL_NUM_THREADS: String(threads),
    OPENBLAS_NUM_THREADS: String(threads),
    HF_HUB_OFFLINE: '1',
    TRANSFORMERS_OFFLINE: '1',
  });
  let running = false;

  return async (pdf, signal) => {
    if (
      !python ||
      !script ||
      !artifacts ||
      [python, script, artifacts].some((path) => !isAbsolute(path))
    ) {
      throw new AdaptivePdfError('unavailable');
    }
    signal.throwIfAborted();
    if (running) throw new AdaptivePdfError('busy');
    running = true;
    try {
      return await new Promise<PdfEvidence[]>((resolve, reject) => {
        const subprocess = spawn(
          python,
          [
            '-I',
            '-B',
            '-X',
            'utf8',
            script,
            '--artifacts-path',
            artifacts,
            ...(maxPages === undefined
              ? []
              : ['--max-pages', String(maxPages)]),
            '--threads',
            String(threads),
          ],
          {
            cwd: dirname(script),
            env: childEnv,
            windowsHide: true,
            stdio: ['pipe', 'pipe', 'ignore'],
          },
        );
        const chunks: Buffer[] = [];
        let size = 0;
        let failure: Error | undefined;

        function stop(error: Error) {
          if (failure) return;
          failure = error;
          subprocess.kill('SIGKILL');
        }
        const onAbort = () =>
          stop(new DOMException('PDF extraction cancelled', 'AbortError'));
        const timer = setTimeout(
          () => stop(new AdaptivePdfError('timeout')),
          timeoutMs,
        );
        signal.addEventListener('abort', onAbort, { once: true });
        if (signal.aborted) onAbort();
        subprocess.stdout.on('data', (chunk: Buffer) => {
          if (failure) return;
          size += chunk.length;
          if (size > maxOutputBytes) {
            stop(new AdaptivePdfError('output'));
            return;
          }
          chunks.push(chunk);
        });
        subprocess.stdin.on('error', () => {
          // An exiting parser can close stdin before the parent finishes writing.
        });
        subprocess.on('error', () => {
          failure ??= new AdaptivePdfError('failed');
        });
        subprocess.on('close', (code) => {
          clearTimeout(timer);
          signal.removeEventListener('abort', onAbort);
          if (failure || code !== 0) {
            reject(failure ?? new AdaptivePdfError('failed'));
            return;
          }
          try {
            resolve(decodeEvidence(Buffer.concat(chunks, size)));
          } catch (error) {
            reject(
              error instanceof AdaptivePdfError
                ? error
                : new AdaptivePdfError('failed'),
            );
          }
        });
        subprocess.stdin.end(pdf);
      });
    } finally {
      running = false;
    }
  };
}
