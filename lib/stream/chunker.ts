/**
 * Stream_Chunker: splits text into chunks of exactly one Unicode code point,
 * so surrogate pairs are never split. Joining the chunks yields the input.
 */
export function chunkText(text: string): string[] {
  return Array.from(text)
}
