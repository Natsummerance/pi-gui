import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { CustomProviderStore } from "../dist/custom-provider-store.js";

const endpoint = {
  providerId: "local-endpoint",
  baseUrl: "http://localhost:8080/v1",
  models: [{ id: "test-model" }],
};

async function withStore(
  run: (store: CustomProviderStore, path: string) => Promise<void>,
): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), "pi-custom-provider-"));
  // Retain synthetic fixtures for failure inspection, per repository policy.
  const path = join(dir, "models.json");
  await run(new CustomProviderStore(path), path);
}

for (const providers of [[], ["saved-value"], null, false, 0, "saved-value"]) {
  await test(`rejects malformed providers ${JSON.stringify(providers)} without changing bytes`, async () => {
    await withStore(async (store, path) => {
      const original = `${JSON.stringify({ providers, futureSetting: { retained: true } }, null, 4)}\n`;
      await writeFile(path, original);
      for (const operation of [
        () => store.list(),
        () => store.set(endpoint),
        () => store.delete(endpoint.providerId),
      ]) {
        await assert.rejects(operation, /JSON object for providers/);
        assert.equal(await readFile(path, "utf8"), original);
      }
    });
  });
}

await test("missing file or providers supports saving and reopening an endpoint", async () => {
  for (const initial of [undefined, "", '{"futureSetting":{"retained":true}}']) {
    await withStore(async (store, path) => {
      if (initial !== undefined) await writeFile(path, initial);
      assert.deepEqual(await store.list(), []);
      assert.equal(await store.delete(endpoint.providerId), false);
      await store.set(endpoint);
      assert.deepEqual(await new CustomProviderStore(path).list(), [endpoint]);
      if (initial) {
        const saved = JSON.parse(await readFile(path, "utf8")) as Record<string, unknown>;
        assert.deepEqual(saved.futureSetting, {
          retained: true,
        });
      }
      assert.equal(await store.delete(endpoint.providerId), true);
      assert.deepEqual(await store.list(), []);
    });
  }
});

await test("set and delete preserve unrelated upstream fields and providers", async () => {
  await withStore(async (store, path) => {
    const original = {
      futureSetting: { retained: true },
      providers: {
        upstream: { api: "future-api", customField: ["preserved"] },
      },
    };
    await writeFile(path, JSON.stringify(original));
    await store.set(endpoint);
    const saved = JSON.parse(await readFile(path, "utf8")) as {
      futureSetting: unknown;
      providers: Record<string, unknown>;
    };
    assert.deepEqual(saved.futureSetting, original.futureSetting);
    assert.deepEqual(saved.providers.upstream, original.providers.upstream);
    assert.equal(await store.delete(endpoint.providerId), true);
    assert.deepEqual(JSON.parse(await readFile(path, "utf8")), original);
  });
});

await test("malformed existing target configs are never overwritten", async () => {
  for (const config of [null, false, 0, "saved-value", [], {}]) {
    await withStore(async (store, path) => {
      const original = JSON.stringify({ providers: { [endpoint.providerId]: config } });
      await writeFile(path, original);
      await assert.rejects(() => store.set(endpoint), /not managed by pi-gui/);
      assert.equal(await store.delete(endpoint.providerId), false);
      assert.equal(await readFile(path, "utf8"), original);
    });
  }
});

await test("the queue recovers once malformed saved data is repaired externally", async () => {
  await withStore(async (store, path) => {
    await writeFile(path, '{"providers":[]}');
    await assert.rejects(() => store.set(endpoint), /JSON object for providers/);
    await writeFile(path, '{"providers":{}}');
    await store.set(endpoint);
    assert.deepEqual(await store.list(), [endpoint]);
  });
});

await test("editing a managed endpoint retains advanced model settings and honors removals", async () => {
  await withStore(async (store, path) => {
    const advanced = {
      id: "test-model",
      name: "Local quality model",
      contextWindow: 262144,
      maxTokens: 8192,
      reasoning: true,
      input: ["text", "image"],
      samplingParams: { temperature: 1, top_p: 0.95 },
      compat: { thinkingFormat: "qwen-chat-template" },
    };
    await writeFile(
      path,
      JSON.stringify({
        providers: {
          "local-endpoint": {
            api: "openai-completions",
            baseUrl: endpoint.baseUrl,
            apiKey: "synthetic-old-key",
            authHeader: true,
            piGuiCustomEndpoint: true,
            models: [advanced, { id: "removed-model" }],
          },
        },
      }),
    );
    await store.set({
      ...endpoint,
      baseUrl: "http://127.0.0.1:8007/v1",
      apiKey: "synthetic-new-key",
      models: [{ id: "test-model", contextWindow: 524288 }],
    });
    const edited = JSON.parse(await readFile(path, "utf8")) as {
      providers: Record<
        string,
        {
          baseUrl: string;
          apiKey: string;
          authHeader: boolean;
          models: Record<string, unknown>[];
        }
      >;
    };
    const provider = edited.providers["local-endpoint"];
    assert.equal(provider.baseUrl, "http://127.0.0.1:8007/v1");
    assert.equal(provider.apiKey, "synthetic-new-key");
    assert.equal(provider.authHeader, true);
    assert.deepEqual(provider.models, [{ ...advanced, contextWindow: 524288 }]);
    await store.set({ ...endpoint, apiKey: "" });
    const cleared = JSON.parse(await readFile(path, "utf8")) as typeof edited;
    assert.equal(cleared.providers["local-endpoint"].apiKey, "unused");
    assert.deepEqual(cleared.providers["local-endpoint"].models, [
      Object.fromEntries(Object.entries(advanced).filter(([key]) => key !== "contextWindow")),
    ]);
  });
});
