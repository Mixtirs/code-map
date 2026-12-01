import AdmZip from 'adm-zip'
import { join } from 'path'
import { mapSources } from '../src/main/pipeline'
import type { RepoGraph } from '../src/shared/types'

const wasmDir = join(__dirname, '../resources')

/** Builds an in-memory GitHub-style zip: every entry sits under `top/`. */
export function makeZip(entries: Record<string, string | Buffer>, top = 'r-main'): Buffer {
  const zip = new AdmZip()
  for (const [path, data] of Object.entries(entries)) {
    zip.addFile(`${top}/${path}`, typeof data === 'string' ? Buffer.from(data, 'utf8') : data)
  }
  return zip.toBuffer()
}

/**
 * A fake fetch Response. The body streams lazily in `chunk`-byte pieces
 * (a Buffer body is sliced; a numeric-size body is not supported here, so pass a Buffer).
 */
export function fakeResponse(
  body: Buffer | null,
  init: { status?: number; contentLength?: number; chunk?: number } = {}
): Response {
  const status = init.status ?? 200
  const headers = new Headers()
  if (init.contentLength !== undefined) headers.set('content-length', String(init.contentLength))
  let stream: ReadableStream<Uint8Array> | null = null
  if (body) {
    const chunk = init.chunk ?? 64 * 1024
    let offset = 0
    stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (offset >= body.length) return controller.close()
        controller.enqueue(new Uint8Array(body.subarray(offset, Math.min(offset + chunk, body.length))))
        offset += chunk
      }
    })
  }
  return { status, ok: status >= 200 && status < 300, headers, body: stream } as unknown as Response
}

export async function mapFiles(files: { path: string; text: string }[]): Promise<RepoGraph> {
  const { graph } = await mapSources({
    repo: { owner: 'o', name: 'r', ref: 'HEAD', url: 'https://github.com/o/r' },
    files,
    skipped: 0,
    warnings: [],
    wasmDir,
    onProgress: () => {}
  })
  return graph
}
