# Day 3 · Review one Results suggestion

Use synthetic data on a single trusted computer. The student owns the measurements, outline and final wording. The model can suggest one or two sentences in English for the Results section.

## Try the local demo

The prepared workspace uses Node 24, the installed app and LM dependencies, and the verified [Day 2 checkpoint](lm/README.md). From the project root run the following commands.

```sh
npm run build
npm run start:local
```

Open [http://127.0.0.1:4174/](http://127.0.0.1:4174/) in a browser on **the same machine**. This process listens only on IPv4 loopback. A cloud workspace and a Mac have separate loopback addresses. There is no public endpoint.

1. Choose **Use example** and **Continue**. The local example uses packet delivery. Check the 100 packets sent and 73 received.
2. Select **Review outline** and check the measurements under Results. Choose **Approve & draft**. At this point the draft contains your notes.
3. Click **Generate suggestion** in the Results section. Compare the candidate with the approved measurements. You can download the current notes while the suggestion is pending.
4. Choose **Use suggestion** to update this section, or **Dismiss** to keep the existing notes. Review the text and download Word and PDF. Manual editing of Results turns off suggestions for that draft.
5. To test corrections, return to **Follow-up**. Change the count or leave one blank. Review and approve the revised outline. Check any prior edits before approving replacement. Missing or inconsistent data leaves a question in brackets and disables generation. A changed reading never reuses a previous suggestion.

### Check a correction across the report

- **BCA** — Enter “This test checks packet delivery. 143 packets were sent. 94 were received.” in the brief. Approve 143 sent and 94 received. Use a suggestion, change 94 to 117 and approve again. Both downloads should contain 117 without the earlier 94. Clear the received count and reapprove. Look for the question and neither received count.
- **BSc CSIT** — Enter “This experiment tests a radio link. Median (ms): 16.4.” in the brief. In Methodology say “I calculated the latency median using only the 189 packets that arrived.” Enter 5 sensors, 233 sent and 16.4 ms. After accepting, revise to 7.25 ms. Check that both files keep the sample of 189, omit 16.4 and state the transmission count separately from the median. P2P does not know the latency sample size from packets sent.
- **User text** — Try writing the earlier median in Methodology. The text remains editable. A recognized previous measurement blocks both downloads until corrected. If the app cannot tell what a repeated number means, it asks you to review it before each download. Keep it only when it describes a different fact.

To try the other profiles, select a different **Results format**. Median booking response time and median packet latency use milliseconds. Output signal-to-noise ratio uses dB. Packet counts are whole numbers. For a latency trial enter 3 transmitting sensors, 120 packets and 42 ms. Change 42 to 35, approve again and check both downloads.

Stop the server with Ctrl+C. Refreshing clears the report. For the browser-only version run `npm run build:offline` after the normal build and open `dist/Prompt2Page.html`. It retains manual editing, the image colorization sample and both downloads. The portable file and standard Vite builds have no model connection.

### Preparing a separate Mac copy

The source archive omits packages and weights. A fresh setup needs an internet connection for dependencies. The following instructions assume an extracted, clean copy on Apple Silicon with Node 24 and npm 11. They are untested on the M4 Air.

```sh
npm ci --ignore-scripts --no-audit --no-fund
(cd lm && npm ci --ignore-scripts --no-audit --no-fund && node weights.mjs)
npm run build
npm run start:local
```

The model worker uses the prebuilt Metal backend on Apple Silicon and CPU on Linux. It checks the local GGUF digest on each run. A missing model or incompatible runtime leaves the manual editor available. No API key is needed. See [Day 2 model provenance and setup](lm/README.md) for packaging, license and Linux details.

## What is enforced

- Only the opt-in local server activates the controls. The browser requires an approved revision and an unedited Results section. Other report sections use the existing drafting rules. The description, answers, project identity and outline stay in the tab.
- The same-origin POST carries an approval flag and a fixed measurement type with numeric strings. The loopback server checks the host, origin, content type, size, keys, values and count relationships. Approval is enforced by the browser. The flag alone cannot prove a person's decision to the server. There is no account system or multi-user isolation. Do not expose this server through a proxy or tunnel.
- The server runs one worker at a time. A fresh process loads Qwen3-0.6B Q4_K_M for each request. The first model response must match a limited set of sentences calculated from the approved fields. Otherwise a second inference uses a grammar limited to those sentences. **Direct wording** means the first response matched. **Constrained wording** means the second pass selected a permitted phrasing. Both use the actual model. Failed checks never replace text.
- The server and browser check the result against the reading. A manual edit, cancellation or navigation invalidates pending suggestions. The editable snapshot supplies both exports. The tab keeps prior complete approved readings for the current brief to check revisions. These values stay out of model requests and downloads. A student can still type unsupported statements. The English rules for detecting measurements elsewhere in the brief can miss paraphrases. Verify the complete report.
- This is a development demonstration. It cannot establish real-world accuracy, TU compliance or the truth of entered numbers. No retrieval, fine-tuning, external inference service or public deployment is involved.

## Reproduce the checks

Run with built assets and an installed Playwright Chromium. If necessary, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to your installed Chromium binary.

```sh
npm run build
npm run build:offline
npm test
(cd lm && node --test *.test.mjs)
npm run test:browser
npm run test:local
```

The first browser suite uses offline assets and simulated replies. The last command runs real local inference through the browser on a temporary loopback port. It checks both programs, an omitted value, a revision, explicit acceptance and the downloaded DOCX and PDF text. Synthetic screenshots and files go to the Playwright output directory. The Day 2 benchmark remains separately runnable in `lm/`.
