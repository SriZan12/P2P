# Day 4 · Trace a result to one test run

Use synthetic data. You enter one reading and transcribe the corresponding test log. P2P compares the entries. It cannot open the underlying log, prove that a run happened or detect the same mistake entered twice.

## Try it without a server

Open the portable HTML file in a browser. In a prepared workspace, run `npm run build` followed by `npm run build:offline` and open `dist/Prompt2Page.html`. The portable copy works without a model. Closing or refreshing clears your report.

1. Select **Try log example** on a blank report, then **Continue**. Both entries say 162 packets were sent in run R7. The student's notes say 98 arrived. Log BENCH-A says 89.
2. Select **Review outline** and **Approve & draft** with the discrepancy unresolved. Results asks which count belongs to the run. Download Word and PDF. Neither should attribute a measurement to the log.
3. Return to **Follow-up** and check the original entry. In this example choose **Use logged values**. This copies all of the log's measurements into the form. You can also correct a transcription error by hand.
4. Review and approve again. The draft now contains the measurement notes. Choose **Use checked notes** to include the line “Student log · BENCH-A · Run R7” under Results. Compare the two downloads. Editing Methodology keeps the reference. Editing Results detaches it.

## Try your own synthetic case

For BSc CSIT choose a semester, enter a brief, select **Continue** and **Compare a test log**. Choose **Sensor packet latency**. Enter 7 sensors, 251 packets sent and a median of 15.25 ms on both sides. Use TELEMETRY for the log and T8 for both run IDs. Selecting seconds leaves a question even when the numbers match. Check the original units before choosing ms. The packet count alone cannot establish how many observations contributed to the median.

- Use anonymous IDs of 1–32 ASCII letters or digits. Hyphens and underscores are allowed after the first character. The comparison trims outer spaces and preserves case. Log and run IDs appear in accepted downloads. Avoid names and personal identifiers.
- The supported measurements are packet delivery, sensor packet latency, booking response time and output signal-to-noise ratio. Enter numbers only in numeric fields. Matching requires the same role, digits, precision and units. No rounding or unit conversion takes place.
- An incomplete or contradictory comparison prevents both kinds of acceptance and model generation. A valid source allows copying its measurements only when run, metric and unit agree. Changing input requires renewed approval. Check any prior edits before replacing the draft. **Remove log** leaves the student's measurements available without a reference. Switching measurement type clears both sets of entries.
- This check applies to structured Results. A student can write unsupported text elsewhere or remove the comparison. Check the whole report and any bracketed questions. The log reference is a pointer for the author. It does not establish academic approval, replace a bibliography or certify TU formatting.

## Optional local wording

Use the [Day 3 local setup](DAY3.md) on one trusted machine only. Never share the server through a tunnel, proxy or public preview. After approval select **Generate suggestion**. Only the measurement type, numeric fields and approval flag go to the loopback server. The log IDs, run IDs and duplicate entry stay in the browser. **Use suggestion** links a matching reference. **Dismiss** leaves the draft unchanged. If the model is unavailable, use checked notes. Manual drafting without a log is still available.

## Verify in the prepared workspace

Build both versions as above. Use the installed Chromium and cached, verified Day 2 weights for the last command. The browser suite uses disk assets and simulated responses. The local suite uses the real loopback server.

```sh
npm test
(cd lm && node --test *.test.mjs)
npm run test:browser
npm run test:local
```

### Worker timing and validation

The isolated worker first tries ordinary wording. As soon as a partial response cannot become an allowed sentence, the worker stops that attempt. The second pass uses the same input within the same request and constrains generation to the allowed sentences. Only a completed response that exactly matches the reading can appear in the preview. An aborted prefix can never satisfy that check. No prompt state is shared between requests. The 35-second worker limit and the checked-notes fallback remain in place.
