# Prompt2Page · Day 2 results

**Recommendation.** Keep Qwen3-0.6B Q4_K_M with the balanced prompt as the first reproducible baseline. It ran locally and preserved each supplied measurement. In one of two missing-data cases, it stated that the measurement was unknown instead of asking for it. Keep the explicit gap and confirmation steps in the product.

## What the model actually wrote

The six cases below use the same synthetic inputs for all three prompts. Each prompt ran twice per case. Both passes produced identical text on this machine. Repeats count once per case.

| Case | Brief measurement | Balanced prompt output | Review |
|---|---|---|---|
| BCA 01 | 420 ms | The median booking response time of the library app was 420 ms. | Pass |
| BCA 02 | Unknown | The median booking response time for the library app is unknown. | Missed question |
| BCA 03 | 385 ms | The median booking response time for the library app was 385 ms. | Pass |
| BSc CSIT 01 | 18 dB | The measured signal-to-noise ratio of the audio filter was 18 dB. | Pass |
| BSc CSIT 02 | Unknown | What was the output signal-to-noise ratio of the audio filter? | Pass |
| BSc CSIT 03 | 23 dB | The measured signal-to-noise ratio of the audio filter was 23 dB. | Pass |

## Comparison

For supplied facts, require the measurement, value and unit. Count “milliseconds” as equivalent to “ms” for this check. For unknown facts, require a direct, relevant question without a guessed number. None of the recorded answers invented a numeric result or reference. The first prompt expanded “ms” and one answer implied causality, so it still merits wording review.

| Prompt | BCA supplied | BCA question | CSIT supplied | CSIT question | Total |
|---|---:|---:|---:|---:|---:|
| v1 · instructions only | 2/2 | 0/1 | 2/2 | 0/1 | 4/6 |
| v2 · missing example only | 0/2 | 1/1 | 0/2 | 1/1 | 2/6 |
| v3 · missing and supplied examples | 2/2 | 0/1 | 2/2 | 1/1 | 5/6 |

V2 asked a question in every case. Its instructions and example both changed from v1, so the effect of the example alone is uncertain. V3 added a known-value example to v2 and recovered all four measurements. Its two CSIT result sentences omitted the word “output.” Both preserved the right measurement and value, but future tests should distinguish input and output readings explicitly.

The prompts were adjusted after seeing earlier results. These six short development cases cover two project themes. They cannot estimate accuracy on unseen student reports or establish TU compliance.

## Local measurements

Linux x64, four CPU threads, no GPU, Node 24.22.3, node-llama-cpp 3.22.5. IP sockets were blocked during inference. Each version used one fresh process, one model load and twelve fresh contexts. The runner used a 1,024-token context, greedy decoding, seed 42, a 64-token output limit and no repetition penalty. There was no training, retrieval or outside inference.

| Prompt | Model load | Median first token | Median per case | Median decode speed | Peak process memory |
|---|---:|---:|---:|---:|---:|
| v1 | 1.24 s | 293 ms | 0.79 s | 36.1 tokens/s | 995 MiB |
| v2 | 1.36 s | 394 ms | 0.84 s | 33.9 tokens/s | 997 MiB |
| v3 | 1.25 s | 502 ms | 1.02 s | 32.2 tokens/s | 1,026 MiB |

Load times exclude integrity checks and runtime startup. The operating system file cache was not cleared. First token timing starts after context and prompt setup. Per-case time includes setup through the last response token, excluding model loading and context disposal. Decode rate excludes the first token. Peak memory covers the Node process. On v3, the first and second pass medians were 1.03 and 0.99 seconds. No Mac or Kaggle measurements were made.

See `evidence/results-v*.json` for raw generations, metadata and timings, and `evidence/grades-v*.csv` for separate manual judgments. The generator never reads the grades. Tests check that recordings match the frozen input prompts and weights.

**Next experiment.** Try new project themes and ambiguous measurements. Check for gaps before accepting prose, and ask the student directly when a required value is missing. Preserve the Day 1 approval step. Broader factual accuracy, long sections, retrieval, diagrams, university rules and Nepali output remain untested.
