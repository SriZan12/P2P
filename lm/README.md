# P2P-LM · Day 2 local benchmark

Run a small open-weight model on six synthetic English briefs. Each TU program has a known measurement, a missing measurement and a revised measurement. The Day 1 browser demo stays separate and rule-based. This experiment uses the original quantized weights without training or an adapter.

## Running the experiment

Use Node 24 and npm 11. Run the commands below from this folder. A first install downloads public npm packages including model fragments. The tested Linux setup used about 878 MB in this directory plus the npm cache. Keep about 2 GB free. No API key, personal report or external inference service is needed.

**Apple Silicon Mac** (proposed, untested on the M4 Air)

```sh
npm ci --ignore-scripts --no-audit --no-fund
```

**Linux x64 CPU** (tested, skips optional GPU packages)

```sh
npm install --ignore-scripts --no-audit --no-fund --no-save --omit=optional @node-llama-cpp/linux-x64@3.22.5
```

**Either platform** — the following steps can run offline.

```sh
npm test
node weights.mjs
node run.mjs results-v3
```

The last command runs the recommended v3 prompt. The default `npm run baseline` uses the original v1 prompt. Each run loads the model and prints a JSON record with actual generated text under `samples` after the second pass. To compare all three prompts in separate processes, run the following from the same directory.

```sh
for version in results-v1 results-v2 results-v3
do
  node run.mjs "$version" > "local-$version.json" || exit 1
done
```

`npm test` checks fixtures, error handling and previously recorded evidence. Only `run.mjs` performs inference. It accepts a prompt version only. Each response uses a fresh context, no tools, no retrieval and no external API. The runner requests the prebuilt Metal backend on Apple Silicon and CPU on Linux x64. It fails if a compatible prebuilt runtime is unavailable. Do not treat the Linux measurements as Mac benchmarks.

## Model and license

- Base model [Qwen3-0.6B](https://huggingface.co/Qwen/Qwen3-0.6B). Quantized [Unsloth Q4_K_M GGUF](https://huggingface.co/unsloth/Qwen3-0.6B-GGUF/tree/50968a4468ef4233ed78cd7c3de230dd1d61a56b).
- Source of the five weight fragments is the third-party TriPilot npm distribution, version `0.1.0-alpha.1`. Its included LICENSE and NOTICE identify Apache-2.0 and credit Qwen and Unsloth. Apache-2.0 permits commercial use subject to its conditions, including license and attribution requirements when redistributing. The code archive does not contain the weights.
- The setup checked registry integrity, each fragment against its package manifest and the combined file against the TriPilot manifest. Direct Hugging Face access was unavailable, so the upstream file was not independently compared. Expected GGUF size is 396,705,472 bytes and SHA-256 is `ac2d97712095a558e31573f62f466a3f9d93990898b0ec79d7c974c1780d524a`.
- Runtime is `node-llama-cpp` 3.22.5 (MIT) using llama.cpp. The experiment formats a single Qwen3 user message with thinking disabled as specified by the checkpoint template.
- Treat the three recorded prompt comparisons as development evidence. Read [the results](RESULTS.md) for the scoring criteria and limitations.

## Isolation and rollback

Keep `.models/`, `node_modules/` and generated `local-*.json` files out of Git. Reuse a verified GGUF on subsequent runs. A corrupt cache stops execution. Move the bad cache file aside before preparing it again. To return to the approved Day 1 behavior, continue using the existing browser app. No UI, server, database or board integration depends on this directory.
