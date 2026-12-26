import { describe, expect, test } from "bun:test";
import {
  PayloadKind,
  type Item,
  type RangeReadable,
  type StreamHandle,
} from "@flowscripter/pluggable-io-framework-api";
import { rangeCached } from "../../src/decorators/rangeCached.ts";

const content = new Uint8Array(1000).map((_, i) => i % 251);

function streamOf(
  data: Uint8Array,
  chunk = 7,
): ReadableStream<Item<PayloadKind.Js>> {
  let offset = 0;
  return new ReadableStream<Item<PayloadKind.Js>>({
    pull(controller) {
      if (offset >= data.byteLength) {
        controller.close();
        return;
      }
      controller.enqueue({
        payload: {
          kind: PayloadKind.Js,
          data: data.slice(offset, offset + chunk),
        },
      });
      offset += chunk;
    },
  });
}

function countingHandle(data = content) {
  const calls: [number, number][] = [];
  let failNext: Error | undefined;
  const handle: StreamHandle<PayloadKind.Js> & RangeReadable<PayloadKind.Js> = {
    kind: PayloadKind.Js,
    stream: streamOf(data),
    bounded: true,
    payloadType: "bytes",
    readRange: async (start, end) => {
      calls.push([start, end]);
      if (failNext) {
        const error = failNext;
        failNext = undefined;
        throw error;
      }
      return streamOf(data.slice(start, Math.min(end, data.byteLength)));
    },
  };
  return {
    handle,
    calls,
    failOnce(error: Error) {
      failNext = error;
    },
  };
}

async function bytes(
  stream: ReadableStream<Item<PayloadKind.Js>>,
): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  for await (const item of stream) parts.push(item.payload.data);
  return new Uint8Array(Buffer.concat(parts));
}

describe("rangeCached", () => {
  test("returns the same bytes as the underlying handle for any range", async () => {
    const { handle } = countingHandle();
    const cached = rangeCached(handle, { blockSize: 64, maxBlocks: 4 });
    const ranges: [number, number][] = [
      [0, 1000],
      [0, 1],
      [63, 65],
      [64, 128],
      [100, 900],
      [990, 2000],
      [999, Number.MAX_SAFE_INTEGER],
      [1000, 1010],
      [5000, 6000],
      [10, 10],
      [20, 10],
    ];
    for (const [start, end] of ranges) {
      const expected = content.slice(
        start,
        Math.max(start, Math.min(end, content.byteLength)),
      );
      expect(await bytes(await cached.readRange(start, end))).toEqual(expected);
    }
  });

  test("passes the handle's stream and properties through", () => {
    const { handle } = countingHandle();
    const cached = rangeCached(handle);
    expect(cached.kind).toBe(PayloadKind.Js);
    expect(cached.stream).toBe(handle.stream);
    expect(cached.bounded).toBe(true);
    expect(cached.payloadType).toBe("bytes");
  });

  test("repeated and overlapping reads within a block hit the underlying handle once", async () => {
    const { handle, calls } = countingHandle();
    const cached = rangeCached(handle, { blockSize: 128 });
    for (const [start, end] of [
      [0, 10],
      [5, 20],
      [0, 10],
      [100, 128],
      [64, 65],
    ]) {
      await bytes(await cached.readRange(start!, end!));
    }
    expect(calls).toEqual([[0, 128]]);
  });

  test("concurrent reads of the same block share one fetch", async () => {
    const { handle, calls } = countingHandle();
    const cached = rangeCached(handle, { blockSize: 128 });
    await Promise.all(
      [0, 10, 20, 30].map(async (start) =>
        bytes(await cached.readRange(start, start + 5)),
      ),
    );
    expect(calls).toEqual([[0, 128]]);
  });

  test("fetches only the blocks a range covers, lazily", async () => {
    const { handle, calls } = countingHandle();
    const cached = rangeCached(handle, { blockSize: 100 });
    const reader = (await cached.readRange(150, 1000)).getReader();
    expect(calls).toEqual([]);
    const first = await reader.read();
    expect(first.value?.payload.data).toEqual(content.slice(150, 200));
    expect(calls).toEqual([[100, 200]]);
    await reader.cancel();
    expect(calls).toEqual([[100, 200]]);
  });

  test("evicts the least recently used block beyond maxBlocks", async () => {
    const { handle, calls } = countingHandle();
    const cached = rangeCached(handle, { blockSize: 100, maxBlocks: 2 });
    const read = async (start: number) =>
      bytes(await cached.readRange(start, start + 1));
    await read(0);
    await read(100);
    await read(0);
    await read(200);
    expect(calls).toHaveLength(3);
    await read(0);
    expect(calls).toHaveLength(3);
    await read(100);
    expect(calls).toHaveLength(4);
    expect(calls[3]).toEqual([100, 200]);
  });

  test("propagates underlying errors unchanged and does not cache them", async () => {
    const { handle, calls, failOnce } = countingHandle();
    const cached = rangeCached(handle, { blockSize: 100 });
    const error = new Error("upstream failed");
    failOnce(error);
    let caught: unknown;
    try {
      await bytes(await cached.readRange(0, 10));
    } catch (e) {
      caught = e;
    }
    expect(caught).toBe(error);
    expect(await bytes(await cached.readRange(0, 10))).toEqual(
      content.slice(0, 10),
    );
    expect(calls).toEqual([
      [0, 100],
      [0, 100],
    ]);
  });

  test("propagates errors raised while the underlying stream is read", async () => {
    const error = new Error("stream failed");
    const handle: StreamHandle<PayloadKind.Js> & RangeReadable<PayloadKind.Js> =
      {
        kind: PayloadKind.Js,
        stream: streamOf(content),
        readRange: async () =>
          new ReadableStream<Item<PayloadKind.Js>>({
            pull(controller) {
              controller.error(error);
            },
          }),
      };
    let caught: unknown;
    try {
      await bytes(await rangeCached(handle).readRange(0, 10));
    } catch (e) {
      caught = e;
    }
    expect(caught).toBe(error);
  });

  test("rejects a non-positive block size or capacity", () => {
    const { handle } = countingHandle();
    expect(() => rangeCached(handle, { blockSize: 0 })).toThrow(RangeError);
    expect(() => rangeCached(handle, { maxBlocks: 1.5 })).toThrow(RangeError);
  });
});
