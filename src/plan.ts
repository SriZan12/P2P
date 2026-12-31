// Only these categories cross the opt-in loopback boundary. A plan proposes
// wording for the student to review. It cannot supply facts or grant approval.
export type PlanInput = {
  program: 'BCA' | 'BSc CSIT'
  topic: 'quality' | 'training' | 'functional' | 'network' | 'software' | 'general'
  need: 'scores' | 'loader' | 'outcomes' | 'method' | 'observations' | 'next' | 'confirm'
}

export type PlanChoice = { question: string; method: string; results: string }

const topics = {
  quality: {
    focus: 'the image quality evaluation',
    method: ['Image Comparison Procedure', 'Image Selection and Evaluation Metrics'],
    results: ['Image Quality Results', 'Visual Observations and Quality Scores'],
  },
  training: {
    focus: 'model training',
    method: ['Training Data and Sampling', 'Data Loading and Training Procedure'],
    results: ['Training Observations', 'Training Run Results and Limitations'],
  },
  functional: {
    focus: 'functional testing',
    method: ['Test Cases and Expected Behavior', 'Functional Test Design'],
    results: ['Observed Test Outcomes', 'Expected and Actual Behavior'],
  },
  network: {
    focus: 'the network experiment',
    method: ['Network Setup and Test Procedure', 'Network Measurement Design'],
    results: ['Network Test Results', 'Traffic Observations and Interpretation'],
  },
  software: {
    focus: 'software development',
    method: ['System Design and Implementation', 'Development and Testing Procedure'],
    results: ['Software Evaluation', 'Observed Behavior and Limitations'],
  },
  general: {
    focus: 'the project',
    method: ['Project Approach', 'Materials and Procedure'],
    results: ['Findings and Discussion', 'Observations and Limitations'],
  },
} as const

function questions(focus: string) {
  return {
    scores: [
      'What aggregate PSNR (dB) and SSIM did the evaluation you actually ran report?',
      'Which images did you evaluate, and what aggregate PSNR (dB) and SSIM did you record for that run?',
    ],
    loader: [
      'Which sampler and data loader did the executed training run use to form batches?',
      'What sampler and data loader settings can you confirm from the training code you actually ran?',
    ],
    outcomes: [
      'Which functional tests did you run, and what outcome did you observe for each?',
      'For each executed test case, how did the actual outcome compare with the expected behavior?',
    ],
    method: [
      'Which steps in ' + focus + ' did you carry out, and which remain planned?',
      'What inputs and tools did you use for ' + focus + ', and in what order?',
    ],
    observations: [
      'What did you observe during ' + focus + ', and under what conditions?',
      'Which results from ' + focus + ' can you verify against your notes or logs?',
    ],
    next: [
      'Which limitation of ' + focus + ' would you address first?',
      'What would you change in ' + focus + ', and how would you test that change?',
    ],
    confirm: [
      'Which details of ' + focus + ' can you confirm from your own records?',
      'What, if anything, in the description of ' + focus + ' still needs correction?',
    ],
  } satisfies Record<PlanInput['need'], [string, string]>
}

function exactRecord(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

export function isPlanInput(value: unknown): value is PlanInput {
  return exactRecord(value, ['program', 'topic', 'need']) &&
    (value.program === 'BCA' || value.program === 'BSc CSIT') &&
    typeof value.topic === 'string' && Object.hasOwn(topics, value.topic) &&
    typeof value.need === 'string' && Object.hasOwn(questions(''), value.need)
}

export function planChoices(input: PlanInput): PlanChoice[] {
  if (!isPlanInput(input)) return []
  const { focus, method, results } = topics[input.topic]
  const prompts = questions(focus)[input.need]
  // The question can vary independently, but the two headings stay together.
  const choice = (q: 0 | 1, pair: 0 | 1) => ({
    question: prompts[q], method: method[pair], results: results[pair],
  })
  return [choice(0,0), choice(1,1), choice(0,1), choice(1,0)]
}

export function matchesPlan(input: PlanInput, value: unknown): value is PlanChoice {
  return exactRecord(value, ['question', 'method', 'results']) &&
    planChoices(input).some(option => option.question === value.question &&
      option.method === value.method && option.results === value.results)
}
