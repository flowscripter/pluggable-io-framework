import {
  PayloadKind,
  type Item,
  type RangeReadable,
  type StreamHandle,
} from "@flowscripter/pluggable-io-framework-api";

export interface RangeCacheOptions {
  /** Bytes fetched from the underlying handle per block. Default 256 KiB. */
  readonly blockSize?: number;
  /** Most blocks kept in memory; the least recently used is evicted first. Default 64. */
  readonly maxBlocks?: number;
}

export const DEFAULT_RANGE_CACHE_BLOCK_SIZE = 256 * 1024;
export const DEFAULT_RANGE_CACHE_MAX_BLOCKS = 64;

type JsRangeHandle = StreamHandle<PayloadKind.Js> &
  RangeReadable<PayloadKind.Js>;

function positiveInteger(name: string, value: number): number {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive integer, got ${value}`);
  }
  return value;
}

/**
 * Wraps a `RangeReadable` handle with a block cache for `readRange`.
 *
 * Every `readRange(start, end)` is served from fixed-size blocks aligned to
 * `blockSize`. A missing block is fetched once from the underlying handle
 * with `readRange(blockStart, blockStart + blockSize)`, so many small or
 * overlapping reads within a block cost one underlying read. Concurrent
 * reads of the same block share one fetch. Blocks are fetched lazily as the
 * returned stream is pulled, and at most `maxBlocks` are kept, evicting the
 * least recently used.
 *
 * A failed fetch rejects with the underlying error and is not cached, so the
 * next read of that block tries the underlying handle again. A block shorter
 * than `blockSize` marks the end of the data.
 *
 * The handle's own `stream` is passed through unchanged. Only JS payloads
 * are cached, since native payloads are not plain bytes.
 */
export function rangeCached(
  handle: JsRangeHandle,
  options: RangeCacheOptions = {},
): JsRangeHandle {
  const blockSize = positiveInteger(
    "blockSize",
    options.blockSize ?? DEFAULT_RANGE_CACHE_BLOCK_SIZE,
  );
  const maxBlocks = positiveInteger(
    "maxBlocks",
    options.maxBlocks ?? DEFAULT_RANGE_CACHE_MAX_BLOCKS,
  );
  const blocks = new Map<number, Promise<Uint8Array>>();

  async function fetchBlock(index: number): Promise<Uint8Array> {
    const start = index * blockSize;
    const reader = (
      await handle.readRange(start, start + blockSize)
    ).getReader();
    const parts: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value.payload.data);
      length += value.payload.data.byteLength;
    }
    const block = new Uint8Array(length);
    let offset = 0;
    for (const part of parts) {
      block.set(part, offset);
      offset += part.byteLength;
    }
    return block;
  }

  function getBlock(index: number): Promise<Uint8Array> {
    let block = blocks.get(index);
    if (block) {
      blocks.delete(index);
      blocks.set(index, block);
      return block;
    }
    block = fetchBlock(index);
    blocks.set(index, block);
    block.catch(() => {
      if (blocks.get(index) === block) blocks.delete(index);
    });
    while (blocks.size > maxBlocks) {
      blocks.delete(blocks.keys().next().value as number);
    }
    return block;
  }

  async function readRange(
    start: number,
    end: number,
  ): Promise<ReadableStream<Item<PayloadKind.Js>>> {
    let position = start;
    return new ReadableStream<Item<PayloadKind.Js>>(
      {
        async pull(controller) {
          if (position >= end) {
            controller.close();
            return;
          }
          const index = Math.floor(position / blockSize);
          const block = await getBlock(index);
          const blockStart = index * blockSize;
          const data = block.subarray(
            position - blockStart,
            Math.min(end - blockStart, block.byteLength),
          );
          if (data.byteLength > 0) {
            controller.enqueue({
              payload: { kind: PayloadKind.Js, data: data.slice() },
            });
          }
          position = blockStart + blockSize;
          if (block.byteLength < blockSize || position >= end)
            controller.close();
        },
      },
      { highWaterMark: 0 },
    );
  }

  return {
    kind: handle.kind,
    stream: handle.stream,
    bounded: handle.bounded,
    payloadType: handle.payloadType,
    readRange,
  };
}
