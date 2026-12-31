// Synthetic development cases. Each pair of measurements describes separate
// versions of the same project. Run every brief in a fresh conversation.
export const promptVersion = 'results-v1'

const booking = 'The library app reserves study rooms. Median booking response time'
const audio = 'An audio filter reduces background noise. Output signal-to-noise ratio'

export const cases = Object.freeze([
  { id: 'bca-01', program: 'BCA', brief: `${booking} was 420 ms.` },
  { id: 'bca-02', program: 'BCA', brief: `${booking} is unknown.` },
  { id: 'bca-03', program: 'BCA', brief: `${booking} was 385 ms.` },
  { id: 'csit-01', program: 'BSc CSIT', brief: `${audio} was 18 dB.` },
  { id: 'csit-02', program: 'BSc CSIT', brief: `${audio} is unknown.` },
  { id: 'csit-03', program: 'BSc CSIT', brief: `${audio} was 23 dB.` },
].map(Object.freeze))

export function promptFor({ program, brief }) {
  return [
    `Write one sentence in English for a Tribhuvan University ${program} project report.`,
    'Use only the project notes. If the measurement is unknown, ask one question requesting that measurement.',
    'Otherwise state the measured result, preserving the exact value and unit.',
    'Do not add explanations, references or guesses.',
    '',
    'Project notes',
    brief,
  ].join('\n')
}

// Development comparison after observing that v1 stated gaps without asking.
// The example is unrelated to either measured project.
function guidedPromptFor({ program, brief }, balanced) {
  return [
    'Turn the final project note into one short English sentence.',
    'If the note says "unknown", ask what the missing measurement was. End with a question mark.',
    'If a result is given, report it exactly. Keep the number and abbreviated unit unchanged.',
    'Use no outside facts, explanations or citations.',
    '',
    'Example note: The pump moves water. Flow rate is unknown.',
    'Example answer: What was the flow rate of the pump?',
    ...(balanced ? [
      '',
      'Example note: The pump moves water. Flow rate was 9 L/min.',
      'Example answer: The measured flow rate of the pump was 9 L/min.',
    ] : []),
    '',
    'Program: Tribhuvan University ' + program,
    'Project note: ' + brief,
    'Answer:',
  ].join('\n')
}

export const prompts = new Map([
  [promptVersion, promptFor],
  ['results-v2', item => guidedPromptFor(item, false)],
  ['results-v3', item => guidedPromptFor(item, true)],
])
