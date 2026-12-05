// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCaptcha } from "./captcha";

// Stand-in for cap-widget's window.Cap: solve() hands out numbered tokens, reset() clears the current one.
let instances;
beforeEach(() => {
  instances = [];
  let n = 0;
  window.Cap = class {
    constructor(config) {
      this.config = config;
      this.token = null;
      this.widget = { remove: vi.fn() };
      this.reset = vi.fn(() => (this.token = null));
      this.solve = vi.fn(async () => {
        this.token = `token-${++n}`;
        return { success: true, token: this.token };
      });
      instances.push(this);
    }
  };
});
afterEach(() => delete window.Cap);

describe("createCaptcha", () => {
  it("creates one hidden widget for the endpoint and solves a fresh token per attempt", async () => {
    const captcha = createCaptcha({ endpoint: "https://cap.example/key/" });
    expect(instances).toHaveLength(1);
    expect(instances[0].config).toEqual({ apiEndpoint: "https://cap.example/key/" });
    expect(await captcha.token()).toBe("token-1");
    expect(await captcha.token()).toBe("token-2");
    expect(instances[0].reset).toHaveBeenCalledTimes(1); // the spent token is cleared before re-solving
  });

  it("turns a failed or empty solve into a readable error", async () => {
    const captcha = createCaptcha({ endpoint: "https://cap.example/key/" });
    instances[0].solve.mockRejectedValueOnce(new Error("blocked"));
    await expect(captcha.token()).rejects.toThrow("Could not verify that you're human (blocked).");
    instances[0].solve.mockResolvedValueOnce(undefined);
    await expect(captcha.token()).rejects.toThrow("Could not verify that you're human.");
  });

  it("removes its widget on destroy", () => {
    createCaptcha({ endpoint: "x" }).destroy();
    expect(instances[0].widget.remove).toHaveBeenCalled();
  });
});
