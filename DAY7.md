# Day 7 · Review a working draft

Draft review helps you find unanswered questions and check whether your selected test log will appear in both downloads. It uses the current outline and text. It cannot establish that an experiment took place or certify a report against university requirements.

Use synthetic data on one trusted computer. The portable HTML uses checked notes and works offline. An [optional local model](DAY3.md) can suggest Results wording on a prepared machine. Keep that server on loopback. Never expose it through a proxy or tunnel. Save both downloads before refreshing or starting another report.

## Try a missing fact

1. Choose BCA or BSc CSIT. Enter the project title and description below, then select **Continue**. In the CSIT example, choose 7th Semester for the demonstration. These are illustrative scenarios.
2. Enter the method. Leave the question about future work unanswered. Select **Compare a test log**, choose the format, and enter **Your run ID** from your notes.
3. Select **Import CSV** and open the matching file. Check the run and row before selecting **Use CSV entry**. Leave your own measurements empty for now. The imported values are separate from your answers.
4. Choose **Review outline** and **Approve & draft**. Find the Results and future work gaps in **Draft review**. Try following a link to its section. A working draft can keep bracketed questions. Download it and check that there is no result or attached log for the missing measurement.
5. Return to **Follow-up**. Enter the future work answer, check the selected values and choose **Use logged values**. Review the revised outline and approve it again. Reapproval rebuilds the draft. Save manual edits you want to keep before confirming replacement.
6. A matching log is still a proposal. Choose **Use checked notes** to attach the source. In local model mode you can instead choose **Generate suggestion**, compare it with your log, then select **Use suggestion**. A pending suggestion cannot enter a download.
7. Download Word and PDF. Compare the measurements and the single Results reference against the expected example. Edit the Results text yourself and check again. That removes the attached reference. Editing an unrelated section keeps it.

## BCA · Color restoration for scanned photographs

- **Description** — This study examines image quality after adding color to grayscale scans.
- **Method** — I paired each colorized scan with its reference and calculated the output signal-to-noise ratio.
- **Future work** — Repeat the test on lower resolution scans.
- **Format** — Output signal-to-noise ratio. The intended run is `F7`.

Save the following as `BCA.csv` or use the copy in the review kit.

```csv
log_id,run_id,unit,snr
OTHER,F6,dB,19.80
PRINT-A,F7,dB,28.350
HIDDEN,F8,dB,32.66
```

Expect **28.350 dB** and `Student log · PRINT-A · Run F7 · CSV row 3`. The header counts as row 1.

## BSc CSIT · Packet delay in a greenhouse sensor network

- **Description** — This experiment examines packet delays between greenhouse sensors and a gateway.
- **Method** — I paired send and arrival timestamps by packet ID and calculated the median delay.
- **Future work** — Repeat with more sensors during peak traffic.
- **Format** — Sensor packet latency. The intended run is `G8`.

Save the following as `CSIT.csv` or use the copy in the review kit.

```csv
log_id,run_id,unit,sensors,packets_sent,median_latency
OTHER,G6,ms,9,160,7.185
HIDDEN,G7,ms,11,701,5.04
GREEN-B,G8,ms,8,347,6.250
```

Expect **8 sensors**, **347 packets sent**, **6.250 ms** median packet latency and `Student log · GREEN-B · Run G8 · CSV row 4`. The sent count alone cannot tell you how many packets arrived.

## Try a source correction

In a new synthetic report enter “I inspected run R7.” in Methodology. Compare a manually entered log with ID `LAB-A`, run `R7`, and the same measurements and units on both sides. When the entries match, change both run IDs to `R70` before approving the first outline. Approve the outline and accept the checked notes.

Both downloads should remain blocked while the method names R7. Follow the warning to the section, compare with the actual log, then correct the sentence to “I inspected run R70.” Your reviewed text and the attached source should now agree.

## What to review yourself

- A gap is a visible request for information. Blank sections, copied formal references and recognized stale claims need correction. A repeated number without enough context can prompt you to check whether it describes something else.
- Renaming or moving sections changes the review order. If you remove Results from the outline, there is no Results reference to attach.
- Keep the original CSV and its row order. Only the accepted log identifier, run identifier and optional row belong in the generated reference. Leave personal details out of identifiers.
- The app checks recognizable wording within the current project. Unusual phrasing can slip through and a legitimate comparison can require clarification. Read the whole draft. There is no automatic source authentication, university compliance judgment or research citation check.
- With local AI enabled, a request sends the approval flag, measurement type and numeric strings to the local server. You can still use checked notes if the model is unavailable. The portable build sends no model requests.

See [Day 6](DAY6.md#reproduce-in-a-prepared-workspace) for the build and test commands. The local inference suite needs the pinned weights. Run it separately from other heavy workloads.
