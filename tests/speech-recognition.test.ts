import { afterEach, describe, expect, it, vi } from "vitest";

import {
  browserSpeechRecognition,
  requestMicrophoneAccess,
  type RecognitionHandlers,
} from "@/lib/speech-recognition";

// A fake Web Speech recognition object, so the provider's
// event wiring can be exercised without a microphone: the
// test drives result/error/end events exactly as a browser
// would.
class FakeRecognition {
  lang = "";
  interimResults = false;
  continuous = true;
  maxAlternatives = 0;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  started = false;
  stopped = false;

  start() {
    this.started = true;
  }

  stop() {
    this.stopped = true;
  }

  abort() {}

  emitResult(transcript: string, isFinal: boolean) {
    const alternative = { transcript };
    const result = Object.assign([alternative], { isFinal });
    this.onresult?.({
      resultIndex: 0,
      results: Object.assign([result], { length: 1 }),
    });
  }

  emitError(error: string) {
    this.onerror?.({ error });
  }

  emitEnd() {
    this.onend?.();
  }
}

let lastInstance: FakeRecognition | null = null;

function installFake() {
  lastInstance = null;
  const ctor = class extends FakeRecognition {
    constructor() {
      super();
      // eslint-disable-next-line @typescript-eslint/no-this-alias
      lastInstance = this;
    }
  };
  vi.stubGlobal("webkitSpeechRecognition", ctor);
}

function handlers() {
  return {
    onInterim: vi.fn(),
    onFinal: vi.fn(),
    onError: vi.fn(),
    onEnd: vi.fn(),
  } satisfies RecognitionHandlers;
}

describe("browserSpeechRecognition", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    browserSpeechRecognition.stop();
  });

  it("reports support only when a constructor exists", () => {
    expect(browserSpeechRecognition.supported()).toBe(false);
    installFake();
    expect(browserSpeechRecognition.supported()).toBe(true);
  });

  it("delivers interim results as interim and final results as final", () => {
    installFake();
    const h = handlers();
    browserSpeechRecognition.start("ja-JP", h);
    const recognition = lastInstance;
    expect(recognition?.started).toBe(true);
    expect(recognition?.lang).toBe("ja-JP");
    expect(recognition?.interimResults).toBe(true);
    expect(recognition?.continuous).toBe(false);

    recognition?.emitResult("あしたの", false);
    expect(h.onInterim).toHaveBeenCalledWith("あしたの");
    expect(h.onFinal).not.toHaveBeenCalled();

    recognition?.emitResult("明日の点検をします", true);
    expect(h.onFinal).toHaveBeenCalledWith("明日の点検をします");

    recognition?.emitEnd();
    expect(h.onEnd).toHaveBeenCalled();
  });

  it("routes errors to onError", () => {
    installFake();
    const h = handlers();
    browserSpeechRecognition.start("id-ID", h);
    lastInstance?.emitError("not-allowed");
    expect(h.onError).toHaveBeenCalledWith("not-allowed");
  });

  it("fails cleanly when recognition is unsupported", () => {
    const h = handlers();
    browserSpeechRecognition.start("ja-JP", h);
    expect(h.onError).toHaveBeenCalledWith("unsupported");
    expect(h.onEnd).toHaveBeenCalled();
  });
});

describe("requestMicrophoneAccess", () => {
  afterEach(() => {
    Reflect.deleteProperty(window.navigator, "mediaDevices");
  });

  function stubGetUserMedia(impl: () => Promise<unknown>) {
    Object.defineProperty(window.navigator, "mediaDevices", {
      value: { getUserMedia: vi.fn(impl) },
      configurable: true,
    });
  }

  it("grants and immediately stops every track", async () => {
    const stop = vi.fn();
    stubGetUserMedia(async () => ({
      getTracks: () => [{ stop }],
    }));
    await expect(requestMicrophoneAccess()).resolves.toBe("granted");
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("maps a refusal to denied and a missing device to no-device", async () => {
    stubGetUserMedia(async () => {
      throw new DOMException("refused", "NotAllowedError");
    });
    await expect(requestMicrophoneAccess()).resolves.toBe("denied");
    stubGetUserMedia(async () => {
      throw new DOMException("none", "NotFoundError");
    });
    await expect(requestMicrophoneAccess()).resolves.toBe("no-device");
  });

  it("reports unavailable where the browser has no media devices API", async () => {
    await expect(requestMicrophoneAccess()).resolves.toBe("unavailable");
  });
});
