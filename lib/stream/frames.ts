export type Segment = "reply" | "final"

export interface ChunkFrame {
  type: "chunk"
  segment: Segment
  chunk: string
}

export interface DoneFrame {
  type: "done"
  segment: "reply"
  exchangeId: string
  veilThickness: number
  /** true when this Exchange brought the veil to 0 */
  closing: boolean
}

export interface BoardFrame {
  type: "board"
  answer: string
}

export type StreamFrame = ChunkFrame | DoneFrame | BoardFrame

const encoder = new TextEncoder()

/** Encodes a frame as one newline-delimited JSON line (UTF-8). */
export function encodeFrame(frame: StreamFrame): Uint8Array {
  return encoder.encode(`${JSON.stringify(frame)}\n`)
}

/**
 * Decodes complete frames from `buffer` (previously buffered text plus newly
 * decoded text). A trailing partial line is returned in `rest` so callers can
 * prepend it to the next read. Read boundaries may fall anywhere, so decode
 * bytes to text with a streaming decoder (e.g. TextDecoderStream) first.
 * Blank lines are ignored.
 */
export function decodeFrames(buffer: string): {
  frames: StreamFrame[]
  rest: string
} {
  const lines = buffer.split("\n")
  const rest = lines.pop() ?? ""
  const frames: StreamFrame[] = []
  for (const line of lines) {
    if (line.trim() === "") continue
    frames.push(JSON.parse(line) as StreamFrame)
  }
  return { frames, rest }
}
