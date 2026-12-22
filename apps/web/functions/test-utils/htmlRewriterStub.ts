/**
 * Minimal Workers `HTMLRewriter` for Node Jest (transformResponse.test.ts).
 * Injects handler output before `</head>` — sufficient for MetaTagInjector `head` selector tests.
 */
type HeadHandler = { element?: (el: { append: (html: string, opts?: { html?: boolean }) => void }) => void }

export class HTMLRewriter {
  #binding: { selector: string; handler: HeadHandler } | null = null

  on(selector: string, handler: HeadHandler): this {
    this.#binding = { selector, handler }
    return this
  }

  transform(response: Response): Response {
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.toLowerCase().includes('text/html')) {
      return response
    }

    const binding = this.#binding
    if (!binding || binding.selector !== 'head' || typeof binding.handler?.element !== 'function') {
      return response
    }

    const chunks: string[] = []
    const mockHead = {
      append(html: string, opts?: { html?: boolean }) {
        if (opts?.html) {
          chunks.push(html)
        }
      },
    }

    binding.handler.element(mockHead)

    const reader = response.body?.getReader()
    if (!reader) {
      return response
    }

    const stream = new ReadableStream({
      start(controller) {
        void (async () => {
          try {
            const parts: Uint8Array[] = []
            // eslint-disable-next-line no-constant-condition -- stream read until done
            while (true) {
              const { done, value } = await reader.read()
              if (done) {
                break
              }
              parts.push(value)
            }
            const decoded = new TextDecoder().decode(
              parts.length === 1 ? parts[0] : concatUint8(parts),
            )
            const injection = chunks.join('')
            const nextHtml = decoded.includes('</head>')
              ? decoded.replace('</head>', `${injection}</head>`)
              : decoded + injection
            controller.enqueue(new TextEncoder().encode(nextHtml))
            controller.close()
          } catch (error) {
            controller.error(error)
          }
        })()
      },
    })

    return new Response(stream, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    })
  }
}

function concatUint8(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}
