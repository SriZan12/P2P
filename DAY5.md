# Day 5 · Import a single test run

For the current importer, see [Choose one run from a CSV](DAY6.md). The steps below document the original single-run workflow.

Use synthetic inputs. A student can compare their own measurement with one row from a small CSV file, then link that row to the accepted Results in Word and PDF. P2P checks whether entries agree. It cannot authenticate a file or establish whether the test happened.

## Review the example

1. Open the portable HTML in a browser. In a prepared workspace run `npm run build` and then `npm run build:offline` to generate `dist/Prompt2Page.html`. For optional model wording follow the [single-computer instructions](DAY3.md). Never expose the local server through a tunnel or proxy.
2. Leave BCA selected for the image colorization example. For the sensor example choose BSc CSIT and select a semester first. Select **Try CSV example**, **Continue** and **Import CSV**.
3. Select **Download sample CSV**, then **Choose CSV** and select your saved file. You can also use **Preview sample** in an illustrative project. On a regular project start in **Follow-up** with **Compare a test log**, then choose the correct **Results format**.
4. Check row 2 in the preview. **Cancel** leaves the current log and your approval unchanged. **Use CSV entry** replaces only the source fields and requires fresh outline approval. The imported values are read-only. Enter your own run ID independently. It must match the log, including case.
5. The BCA example starts with 26.7 dB in the notes and 27.6 dB in the log. The CSIT example starts with 12.04 ms and 12.40 ms. Continue without resolving a difference to leave a question in Results. You can return to **Follow-up** to correct it. Check the original source before choosing **Use logged values**, which copies all measurements for the run.
6. **Review outline** and **Approve & draft**. The notes can now be exported without a reference. Choose **Use checked notes** to attach it, or use the optional local model and select **Use suggestion** after review. Download both files and locate the reference under Results. For BCA it reads “Student log · COLOR-A · Run C5 · CSV row 2”.
7. Editing Results removes the reference. Editing another section preserves it. Replace the CSV to change the source. **Clear row and enter manually** restores a blank source for manual entry. **Remove log** opts out of comparison. Changing the measurement type clears both entries. Review your work before replacing any edited draft.

## Check a correction before downloading

1. In a fresh BCA **Try CSV example**, choose **Continue**. Add “The output signal-to-noise ratio was 26.7 dB.” to your method. Import the sample and choose **Use CSV entry** and **Use logged values** before approving the outline.
2. Approve the outline and select **Use checked notes**. Results should show 27.6 dB. Both download buttons stay disabled because Methodology still says 26.7 dB. P2P identifies the section and leaves your text editable.
3. Change Methodology to “I compared the output with the reference image.” Download both files. Results should show 27.6 dB and one source reference to run C5.

The same check applies after approval and when correcting a measurement by hand. If the reported precision changes from 12.000000 ms to 12 ms, the previous spelling in a recognized measurement also requires correction. Check the original log before changing any wording.

P2P keeps earlier complete readings in this report's memory. They stay out of the model request and downloads. The check recognizes numeric values with familiar English units, labels and verbs. Ambiguous repeated numbers require confirmation at download time. Check handwritten claims, especially paraphrases, other units and measurements outside the selected run. P2P cannot verify every statement in free text.

## File format

Save one UTF-8 text file with a .csv extension, up to 4,096 bytes. Include the exact header for the selected measurement and one data row. Use commas and unquoted fields without spaces. LF and CRLF are supported, as are one optional final line ending and a leading UTF-8 byte order mark. For files with several runs, see [Day 6](DAY6.md).

| Measurement | Header | Synthetic example row |
|---|---|---|
| Output signal-to-noise ratio | `log_id,run_id,unit,snr` | `COLOR-A,C5,dB,27.6` |
| Sensor packet latency | `log_id,run_id,unit,sensors,packets_sent,median_latency` | `SENSOR-B,L5,ms,9,263,12.40` |
| Packet delivery | `log_id,run_id,unit,packets_sent,packets_received` | `BENCH-A,R7,packets,162,89` |
| Booking response time | `log_id,run_id,unit,median_response` | `BOOK-A,B5,ms,184.5` |

Use anonymous IDs of 1–32 ASCII letters or digits, with underscores or hyphens allowed after the first character. Use exact units and digits. Keep decimal precision, including trailing zeroes. The importer rejects wrong units, ambiguous rows and impossible counts. If a file fails, the prior source stays active until successfully replaced or cleared.

## Privacy and verification

The browser reads the selected bytes in memory. Preview data stays separate until confirmed. The app stores no file, filename or draft in persistent browser storage. Refreshing clears the session. Downloads and the original file remain on your device. IDs, measurements and row number are visible in linked exports. Keep the original CSV for anyone who needs to check the reference. A reused ID or an inaccurate source can still mislead a reader.

The portable version uses no model. On the optional local server, an explicit request after approval sends only the measurement type, numeric values and approval flag to loopback. The worker receives the reading only. If inference fails, the student can still use checked notes. No student data was used for these tests or for training.

For the prepared workspace with installed dependencies and Chromium, build both versions and run the checks below. The last suite requires the pinned local model and uses a temporary IPv4 loopback server. Keep it on the same trusted computer.

```sh
npm test
(cd lm && node --test *.test.mjs)
npm run test:browser
npm run test:local
```
