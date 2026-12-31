import {matchesPlan, type PlanInput, type PlanChoice} from './plan.ts'
import {start,revise,questions,type Session} from './report.ts'
import {observations,hasScores} from './observations.ts'
import {reviewEvidence} from './evidence.ts'

export function intake(p:Session) {
  const {training,tests,quality}=observations(p.description)
  const q=questions(p)
  const suggestion=(id:string)=>q.find(x=>x.id===id)?.suggestion
  const compared=p.reading && reviewEvidence(p.reading,p.log)
  const pair=quality || p.reading?.kind==='quality'
  const typed=p.reading ? !compared?.issue : !!p.answers.results.trim()
  const description=p.title+' '+p.description
  const scores=p.reading ? p.reading.kind==='quality' && typed : hasScores(p.answers.results)
  const resultConflict=!!tests.issue || compared?.state==='conflict'
  const needsScores=pair && !scores && !hasScores(suggestion('results') ?? '')
  const need:PlanInput['need'] = training && !p.loaderNote?.trim() ? 'loader' :
    resultConflict ? (tests.issue ? 'outcomes':'confirm') : needsScores ? 'scores' :
    !typed && suggestion('results') ? 'confirm' : tests.text && !tests.known && !typed ? 'outcomes' :
    !p.answers.method.trim() && !suggestion('method') ? 'method' :
    !typed && !tests.known ? 'observations' :
    !p.answers.next.trim() && !suggestion('next') ? 'next' : 'confirm'
  const topic:PlanInput['topic']=need==='loader'?'training':need==='outcomes'?'functional':
    pair?'quality':tests.text?'functional':/\b(network|packets?|sensors?|gateway)\b/i.test(description)?'network':
    /\b(?:colo[u]?ri[sz]\w*|image quality|grayscale)\b/i.test(description)?'quality':
    /\b(?:train\w*|epoch)\b/i.test(description)?'training':
    /\b(?:website|server|app|system|software|application|api)\b/i.test(description)?'software':'general'
  const input:PlanInput={program:p.program,topic,need}
  const facts=q.map(({id,suggestion})=>{
    const result=id==='results'
    const status=(id==='method' && training && !p.loaderNote?.trim()) || (result && resultConflict) ? 'Conflicting' :
      result && compared ? (compared.issue?'Missing':compared.state==='matched'?'Confirmed':'Reported') :
      p.answers[id].trim() ? 'Confirmed' : suggestion || (result && tests.text)?'Reported':'Missing'
    const source=result && compared ? compared.locator || 'Measurement form':
      p.answers[id].trim()?'Your answer':suggestion || (result && tests.text) || (training && id==='method')?'Project brief':'No evidence yet'
    return {id,status,source}
  })
  return {input,training,tests,facts}
}

export function applyPlan(p:Session,choice:PlanChoice) {
  const {input}=intake(p)
  if (!matchesPlan(input,choice)) throw new Error('Request a new proposal for this brief.')
  return revise(p,{plan:{input,choice},outline:p.outline.map(row=>{
    if(row.id!=='method' && row.id!=='results')return row
    return {...row,heading:choice[row.id]}
  })})
}

export function missingSections(p:Session) {
  return start().outline.filter(row=>!p.outline.some(r=>r.id===row.id))
}

export function outlineChanges(p:Session) {
  if (!p.sections.length) return []
  const old=p.sections
  const changes:string[]=[]
  for (const [i,s] of old.entries()) {
    const index=p.outline.findIndex(row=>row.id===s.id)
    if(index===-1)changes.push('Removed “'+s.heading+'”')
    else {
      if(p.outline[index].heading!==s.heading) changes.push('Renamed “'+s.heading+'” to “'+p.outline[index].heading+'”')
      if(i!==index)changes.push('Moved “'+s.heading+'” from '+(i+1)+' to '+(index+1))
    }
  }
  for (const row of p.outline) if(!old.some(s=>s.id===row.id))changes.push('Added “'+row.heading+'”')
  return changes
}
