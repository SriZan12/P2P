---
name: p2p-lm
description: Plan or compare open-weight language models for P2P-LM, local inference on a 16 GB Apple Silicon Mac, retrieval baselines and optional Kaggle LoRA or QLoRA experiments. Use for model selection, profiling and adaptation decisions.
---

# Evaluate P2P-LM choices

Distinguish a candidate checkpoint, its quantized runtime, retrieval and any adapter. Record the actual base model and license. Describe a derivative accurately. Keep student-facing inference independent of proprietary model APIs.

## Make the comparison reproducible

- Check license terms for commercial use and redistribution, checkpoint revision, chat template, supported languages, quantization and runtime compatibility. Report what could not be verified. Compare a small instruct checkpoint first, then a larger candidate sequentially if it fits.
- On the 16 GB M4 Air, measure one model at a time with a realistic prompt, retrieved passages and one section. Include cache, runtime overhead, context and disk requirements. Record cold load, time to first token, throughput, peak memory and repeated-run latency. Do not attribute Linux cloud measurements to the Mac.
- Keep case IDs, prompt and index revisions, decoding settings, context limits, hardware and scoring rules with results. Compare the base model, the same model with retrieval, then a small adapter only where warranted. Include missing information, conflicts, grounded writing, follow-up questions and structured responses.
- If retrieval missed evidence, fix extraction or ranking first. If generation violates a stable behavior across many examples despite sufficient evidence, consider supervised fine-tuning. A formatting bug belongs in the renderer. Preserve the previous baseline.

## When training is requested

Use only cleared Build examples, with separate cloud permission for any hosted notebook. Check current accelerator availability, cost, session limits and storage. Do not assume free GPU capacity. Separate evaluation projects and keys. Use a small dry run, record effective batch size, precision, rank, target modules, steps and validation loss. Keep adapter and base revision together. Check conversion and inference with the target runtime and rerun the same quality cases after quantization. Reject regressions in critical evidence handling.

Return the measured comparison, trade-offs, current recommendation and open uncertainties. A proposed experiment does not authorize training, external data transfer or paid compute.
