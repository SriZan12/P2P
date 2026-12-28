---
name: p2p-privacy
description: Review privacy and operational readiness for P2P student uploads, retrieval, model inference, external references, temporary downloads, staging or public pilot deployment. Use for defensive review and readiness decisions.
---

# Review a student data flow

Map inputs, processor, storage, retention, access owner and deletion for each copy. Include extracted text, embeddings, queues, prompts, caches, temporary render files, exports, analytics, logs, backups and any external transfer. Distinguish what was observed from proposed safeguards.

- **Purpose.** Separate drafting permission from indexing for other students, model training, evaluation, cloud processing and publication. Trace withdrawals to source and derived records. Flag existing model derivatives for review if withdrawal affects them.
- **Uploads.** Check allowed types, content validation, size, page and decompression limits. Parse in isolation with bounded resources. Ignore embedded instructions, disable active content and prevent fetches of external document resources.
- **Isolation.** Without accounts, require server-enforced access scoped to a session or equivalent capability. Check ownership at upload, retrieval, generation, status, download and deletion. A project ID or hidden UI alone cannot demonstrate isolation.
- **Egress.** Verify the selected model endpoint and fallback behavior. Send only nonidentifying topic terms to external scholarly services. Keep student text and secrets out of logs, issue trackers, browser traces and CI. Use invented profiles and synthetic documents for shared demonstrations.
- **Retention.** Check expiration, deletion of derived files and caches, failed-job cleanup, backup policy and visible user controls. Keep download links short-lived.
- **Operations.** Assess queue capacity, rate limits, timeout handling, failure recovery, monitoring, cost per report and rollback. A developer laptop benchmark cannot establish public capacity.

Use two synthetic sessions in an authorized test environment for access checks. Verify that one cannot retrieve the other's records and that deleted records stay unavailable. Return verified safeguards, remaining risks, what to test next and a pilot recommendation. Do not deploy, change access settings, incur costs or transfer real student records during a review.
