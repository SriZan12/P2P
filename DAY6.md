# Day 6 · Choose one run from a CSV

A student can now use a small log without first copying the target row into a new file. Each report compares one run. P2P never averages runs, chooses the best result or decides which run a student meant.

## Try the example

Use synthetic examples on one trusted machine. The portable HTML works without a model. Refreshing clears the draft. Save both downloads before closing the page.

1. Choose **BCA** or **BSc CSIT**. For CSIT choose a semester. Select **Try CSV example**, **Continue**, **Import CSV** and **Preview multiple runs**.
2. Check the run ID in your notes. With more than one row, **Use CSV entry** stays disabled until you make a choice. Select a different run first to see the mismatch warning. The preview does not change your draft.
3. In **Choose a run**, select the intended run listed below. Confirm the log ID, row number and measured values. Select **Use CSV entry**. Only the source fields change. Your intended run and notes stay as you entered them.
4. Check the difference against the original experiment log. For these examples use **Use logged values**. Select **Review outline** and **Approve & draft**.
5. Choose **Use checked notes** to attach the reference. With the optional local model, you can instead choose **Generate suggestion**, review it and select **Use suggestion**. Until you accept, the reference is a preview.
6. Download **Word (.docx)** and **PDF**. Find the Results section. Both files should show the selected measurements and exactly one reference from the table. Editing Results removes that reference. Editing a different section preserves it.

| Example | Initial notes | Selected run | Expected reference |
| --- | --- | --- | --- |
| BCA · Image colorization | 26.7 dB | 27.6 dB | Student log · COLOR-A · Run C5 · CSV row 3 |
| BSc CSIT · Sensor latency | 12.04 ms | 9 sensors, 263 packets sent, 12.40 ms | Student log · SENSOR-B · Run L5 · CSV row 4 |

## Import a different synthetic file

On a fresh brief, enter your project details and continue to **Follow-up**. Choose **Compare a test log**, select the **Results format**, then enter **Your run ID** independently. Choose **Import CSV** and **Choose CSV**. You can also download a single-run template from that dialog and append more runs.

Use one of the four [existing CSV headers](DAY5.md#file-format). Include one header and at least one data row per file, up to 4,096 bytes total. Use UTF-8, commas, no quotes, spaces or blank rows, and LF or CRLF line endings. The header counts as row 1. Keep all measurements in the same format and preserve reported decimal places. Each run ID must be unique within the file, even if log IDs differ. IDs are case-sensitive. A file with a single run still previews row 2 directly.

Example synthetic file for BCA

```csv
log_id,run_id,unit,snr
COLOR-A,C4,dB,24.8
COLOR-A,C5,dB,27.6
COLOR-A,C6,dB,29.3
```

Example synthetic file for BSc CSIT

```csv
log_id,run_id,unit,sensors,packets_sent,median_latency
SENSOR-B,L3,ms,6,180,18.05
SENSOR-B,L4,ms,8,221,14.85
SENSOR-B,L5,ms,9,263,12.40
```

## What to check when something changes

- A duplicate ID or a bad row anywhere in the file prevents import. Correct the file and try again. Canceling or failing to load a file leaves the active log and approval unchanged.
- Confirming a different run from the one you entered leaves a question in Results. Check the run again. You cannot use the other run to overwrite your readings, attach a reference or request a suggestion while the IDs disagree.
- **Replace CSV** requires another approval when confirmed, including when the entries are identical. A changed row number must follow the chosen run. **Clear row and enter manually** removes the CSV attribution.
- If the draft still names a previous run, log or CSV row, check that reference against the selected entry. The warning identifies the section to edit. The app keeps your wording and disables both downloads until you resolve the conflict.
- A valid measurement can be superseded even if another field was blank. For example, copying a complete sensor log can change a latency you entered before you knew the sensor count. Check the old value in Methodology as well as Results.
- In written sections the review recognizes forms such as `1,200 packets sent`, `.015 ms` and `1.5e-2 ms`. Use plain, ungrouped numbers in the structured form and CSV. The original units and decimal precision still matter.

## Try a source correction

1. Start a new BCA report, enter a synthetic title and brief, and continue. In the method field write “I measured only run Alpha from CALIB, using CSV row 2.”
2. Choose **Compare a test log**, set **Results format** to **Output signal-to-noise ratio** and enter `Alpha` as **Your run ID**. Import this CSV.

   ```csv
   log_id,run_id,unit,snr
   CALIB,Alpha,dB,-0.1250
   CALIB,Beta,dB,-0.1250
   ```

3. Choose Alpha on row 2. Select **Use CSV entry**, **Use logged values**, **Review outline**, **Approve & draft** and **Use checked notes**.
4. Swap the two data rows in a copy of the file. Use **Follow-up** and **Replace CSV**, then choose Alpha on row 3. Confirm the entry, approve the outline again and accept the checked notes. The reading stayed the same. Methodology still names the previous row, so both downloads should be disabled.
5. Change “CSV row 2” to “CSV row 3” in Methodology. Download both files. Verify that the method and the single Results reference both identify Alpha on row 3.

## Privacy and limits

The browser validates the whole file in memory. Only the confirmed entry enters the current report. To check corrections, the tab remembers earlier measurements and source identifiers, including row numbers. It does not send this history to the model or include it in downloads. Starting a new report or refreshing clears it. Linked downloads show the chosen log ID, run ID and row. Keep the original file with its row order unchanged.

Review the whole draft yourself. The checks recognize familiar English measurement and source labels. Unusual phrasing can escape detection, and a deliberate comparison with an earlier run may need clarification. P2P cannot authenticate a log, verify every claim or certify compliance with TU requirements.

The optional [local model](DAY3.md) receives the approved measurement type and numeric strings over loopback, with the approval flag. No CSV, IDs or row metadata is sent. Keep this server on one trusted computer. Do not expose it through a tunnel or proxy. The portable version uses checked notes. Use Word for text that the PDF font does not support.

## Reproduce in a prepared workspace

Use the installed dependencies and Chromium. The final command requires the pinned local model and runs on loopback only.

```sh
npm run build
npm run build:offline
npm test
(cd lm && node --test *.test.mjs)
npm run test:browser
npm run test:local
```
