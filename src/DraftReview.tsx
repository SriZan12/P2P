import { ArrowDownRight, CircleAlert, ClipboardList, NotebookTabs } from 'lucide-react'
import type { draftReview, ReviewTarget } from './report.ts'

type Props = {
  review: ReturnType<typeof draftReview>
  jump: (target: ReviewTarget) => void
}

export function DraftReview({review,jump}: Props) {
  const {conflict,target,uncertain,gaps,locator,resultsHeading,attribution} = review
  const source = {
    omitted:'Results not in outline. No log reference.',
    unlinked:'No log reference.',
    missing:'Incomplete details. No log reference.',
    invalid:'Check the log and measurements. No log reference.',
    proposed:'Proposed reference only. Accept matching notes or wording to include it.',
    detached:'Edited by you. The log reference is detached.',
    checked:'Checked notes accepted. Log reference attached.',
    local:locator ? 'Local wording accepted. Log reference attached.' : 'Local wording accepted. No log reference.',
  }
  return <section className="review" aria-labelledby="draft-review-title">
    <div className="reviewHead">
      <h3 id="draft-review-title"><ClipboardList aria-hidden="true"/>Draft review</h3>
      <span className={conflict || gaps.length ? 'gap' : ''}>
        {conflict ? 'Downloads paused' : gaps.length ? gaps.length+' bracketed '+(gaps.length===1?'gap':'gaps') : 'No bracketed gaps'}
      </span>
    </div>
    {conflict && <div className="reviewAlert">
      <p role="status"><CircleAlert aria-hidden="true"/>{conflict}</p>
      {target && <button type="button" onClick={()=>jump(target)}>Fix {target.heading}<ArrowDownRight aria-hidden="true"/></button>}
    </div>}
    {!!gaps.length && <>
      <p>Bracketed questions stay in both files until you fill them in.</p>
      <div className="reviewLinks">
        {gaps.map(({id,heading})=><button type="button" key={id} onClick={()=>jump({kind:'section',id,heading})}>
          Go to {heading}<ArrowDownRight aria-hidden="true"/>
        </button>)}
      </div>
    </>}
    {!!uncertain.size && <p className="gap"><b>Check repeated numbers</b> · {[...uncertain].join(', ')}</p>}
    <p>{resultsHeading && <b>{resultsHeading} · </b>}{source[attribution]}</p>
    {locator && <p className="logRef"><NotebookTabs aria-hidden="true"/>{locator}</p>}
  </section>
}
