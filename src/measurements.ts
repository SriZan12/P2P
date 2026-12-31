// Shared by the form, local inference boundary and suggestion preview.
// Only permitted numeric fields cross the loopback boundary.
export const metrics = {
  booking: { label: 'Booking response time', fields: [
    { key: 'ms', label: 'Median booking response time (ms)', question: 'What was the median booking response time in milliseconds?' },
  ] },
  signal: { label: 'Output signal-to-noise ratio', fields: [
    { key: 'db', label: 'Output signal-to-noise ratio (dB)', question: 'What was the output signal-to-noise ratio in decibels?' },
  ] },
  delivery: { label: 'Packet delivery', fields: [
    { key: 'sent', label: 'Packets sent', question: 'How many packets were sent?' },
    { key: 'received', label: 'Packets received', question: 'How many of those packets were received?' },
  ] },
  latency: { label: 'Sensor packet latency', fields: [
    { key: 'sensors', label: 'Sensors', question: 'How many sensors transmitted packets?' },
    { key: 'sent', label: 'Packets sent', question: 'How many packets did those sensors send in total?' },
    { key: 'ms', label: 'Median packet latency (ms)', question: 'What was the median packet latency in milliseconds?' },
  ] },
  quality: { label: 'Image quality (PSNR and SSIM)', fields: [
    { key: 'psnr', label: 'PSNR (dB)', question: 'What was the peak signal-to-noise ratio (PSNR) in dB?' },
    { key: 'ssim', label: 'SSIM (unitless)', question: 'What was the unitless structural similarity index (SSIM)?' },
  ] },
}

export type Metric = keyof typeof metrics
export type Reading = { kind: Metric; values: Record<string, string> }

function record(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

// A field can be well formed even when the rest of the reading is incomplete.
export function validReadingField(key: string, value: unknown): boolean {
  if (typeof value !== 'string') return false
  if (key === 'ms' || key === 'db' || key === 'psnr' || key === 'ssim') {
    if (!/^-?(0|[1-9]\d{0,8})(\.\d{1,6})?$/.test(value)) return false
    if (key === 'ssim') return Math.abs(Number(value)) <= 1
    return key !== 'ms' || !value.startsWith('-')
  }
  if (key !== 'sent' && key !== 'received' && key !== 'sensors') return false
  return /^(0|[1-9]\d{0,8})$/.test(value) && (key === 'received' || value !== '0')
}

// Keep the student's decimal precision. Reject exponent notation, units in
// numeric fields, unexpected keys, control characters and conflicting counts.
export function readingIssue(r: unknown): string {
  const bad = 'Check the measurement type and fields.'
  if (!record(r) || Object.keys(r).length !== 2 || typeof r.kind !== 'string' ||
    !Object.hasOwn(metrics, r.kind) || !record(r.values)) return bad
  const fields = metrics[r.kind as Metric].fields
  const v = r.values
  if (Object.keys(v).length !== fields.length) return bad
  for (const {key, question} of fields) {
    const value = v[key]
    if (!Object.hasOwn(v, key)) return bad
    if (typeof value !== 'string' || !value) return question
    if (validReadingField(key,value)) continue
    if (key === 'ssim') return question + ' Enter a number from -1 to 1 with up to 6 decimal places.'
    if (key === 'ms' || key === 'db' || key === 'psnr') {
      return question + ' Enter a number with up to 9 digits and 6 decimal places' + (key === 'ms' ? ', zero or above.' : '.')
    }
    return question + (key === 'received' ? ' Enter a whole number from 0 to 999999999.' : ' Enter a whole number from 1 to 999999999.')
  }
  if (r.kind === 'delivery' && Number(v.received) > Number(v.sent)) {
    return 'More packets arrived than were sent. Which counts belong to the same test?'
  }
  if (r.kind === 'latency' && Number(v.sensors) > Number(v.sent)) {
    return 'Each transmitting sensor must send at least one packet. Which counts belong to the same test?'
  }
  return ''
}

export function readingNotes(r: Reading): string {
  const issue = readingIssue(r)
  if (issue) return '[Add details. ' + issue + ']'
  return metrics[r.kind].fields.map(({key, label}) => {
    const unit = key === 'ms' ? ' ms' : key === 'db' || key === 'psnr' ? ' dB' : ''
    return label.replace(/ \((ms|dB|unitless)\)$/, '') + ' = ' + r.values[key] + unit
  }).join('\n')
}

// Closed choices for the decoder, checked again before display and acceptance.
// Limit wording to statements that follow directly from this one observation.
export function allowedResults(r: Reading): string[] {
  if (readingIssue(r)) return []
  const {ms, db, sent, received, sensors, psnr, ssim} = r.values
  const packets = sent === '1' ? 'packet' : 'packets'
  const verb = received === '1' ? 'was' : 'were'
  switch (r.kind) {
    case 'quality':
      // No averaging method, image count or comparative claim was supplied.
      return [
        'The PSNR was ' + psnr + ' dB and the SSIM was ' + ssim + '.',
        'The test recorded a PSNR of ' + psnr + ' dB and an SSIM of ' + ssim + '.',
      ]
    case 'delivery':
      return [
        'Of the ' + sent + ' ' + packets + ' sent, ' + received + ' ' + verb + ' received.',
        'The test recorded ' + sent + ' ' + packets + ' sent and ' + received + ' ' + (received === '1' ? 'packet' : 'packets') + ' received.',
      ]
    case 'latency': {
      const subject = sensors + (sensors === '1' ? ' sensor' : ' sensors')
      // Packets sent is not a sample size. The form never asks how many
      // arrived or how many contributed to the median.
      const transmission = subject + ' sent ' + sent + ' ' + packets + '.'
      const median = 'The median packet latency was ' + ms + ' ms.'
      return [transmission + ' ' + median, median + ' ' + transmission]
    }
    case 'booking':
    case 'signal': {
      const name = r.kind === 'booking' ? 'median booking response time' : 'output signal-to-noise ratio'
      const value = r.kind === 'booking' ? ms + ' ms' : db + ' dB'
      return [
        'The ' + name + ' was ' + value + '.',
        'The test recorded ' + (r.kind === 'booking' ? 'a ' : 'an ') + name + ' of ' + value + '.',
      ]
    }
  }
}

export function matchesReading(r: Reading, text: string): boolean {
  return allowedResults(r).includes(text)
}
