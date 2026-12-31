export const universities = ['Tribhuvan University (TU)', 'Kathmandu University (KU)', 'Pokhara University (PoU)', 'Purbanchal University (PU)', 'Mid-West University (MU)', 'Far Western University (FWU)', 'Nepal Open University (NOU)']
export const courses = ['Bachelor of Computer Applications (BCA)', 'BSc Computer Science and Information Technology', 'Bachelor of Information Technology (BIT)', 'Bachelor of Information Management (BIM)', 'Bachelor of Business Administration (BBA)', 'Bachelor of Business Studies (BBS)', 'BE Computer Engineering', 'Master of Business Administration (MBA)', 'Master of Computer Applications (MCA)']
export const semesters = ['1st','2nd','3rd','4th','5th','6th','7th','8th','9th','10th','11th','12th'].map(n => n+' Semester')
export const templates = {
  'Final Year Project': ['Abstract', 'Introduction', 'Literature Review', 'System Analysis', 'Methodology', 'Implementation', 'Results and Discussion', 'Conclusion and Future Work'],
  'Project Proposal': ['Introduction', 'Problem Statement', 'Objectives', 'Literature Review', 'Methodology', 'Timeline', 'Expected Outcomes'],
  'Assignment': ['Introduction', 'Background', 'Analysis', 'Discussion', 'Conclusion'],
  'Thesis': ['Abstract', 'Introduction', 'Literature Review', 'Research Questions', 'Methodology', 'Results and Discussion', 'Conclusion and Recommendations'],
  'Lab Report': ['Objectives', 'Theory', 'Equipment and Materials', 'Procedure', 'Observations', 'Results and Discussion', 'Conclusion']
}
export type ReportType = keyof typeof templates
export type Paper = {title:string, authors:string, year:string, doi:string, publisher:string}
export type Section = {heading:string, body:string, diagram?:string[]}
export type Material = {name:string, kind:string, text:string}
export type Format = {font:string, size:number, spacing:number, citation:string, headings:string[], diagram:boolean, search:boolean}
export type Profile = {name:string, roll:string, college:string}
export type Project = {
  id:string, university:string, course:string, semester:string, type:ReportType,
  title:string, description:string, profile:Profile, materials:Material[], format:Format,
  sections:Section[], references:Paper[], updated:number, mode:string
}
export const sample = {
  title:'Image Colorization Using Deep Learning',
  description:'This project uses deep learning to add plausible colors to grayscale photographs. I trained a convolutional neural network in Python using TensorFlow on paired color and grayscale images. The model takes the lightness channel in CIELAB space and predicts the two color channels. I combined the predicted channels with the original lightness and converted the result to RGB. I built a Flask web app that lets users upload grayscale photographs and download colorized images. I compared the output with held-out originals using PSNR and SSIM. Outdoor scenes generally looked natural, but clothing and small objects sometimes had muted or incorrect colors.'
}
export const initialProfile = {name:'Hari Sharma', roll:'', college:''}
export function fresh(profile:Profile=initialProfile):Project {
  return {
    id:crypto.randomUUID(), profile, university:universities[0], course:courses[0],
    semester:semesters[7], type:'Final Year Project', title:'', description:'',
    materials:[], format:{font:'Times New Roman',size:12,spacing:1.5,citation:'APA',headings:[],diagram:true,search:true},
    sections:[], references:[], updated:Date.now(), mode:''
  }
}
export function headings(p:Project) {
  return p.format.headings.length ? p.format.headings : templates[p.type]
}
export function universityName(p:Project){return p.university.replace(/\s*\([^()]*\)$/, '')}
export function reportName(p:Project){return p.type==='Final Year Project' ? 'Final Year Project Report' : p.type}
export function citation(paper:Paper,index:number,style:string){
  const {title,authors,year,publisher,doi} = paper
  const info = style === 'IEEE'
    ? `[${index+1}] ${authors}, “${title},” ${publisher}, ${year}.`
    : `${authors} (${year}). ${title.replace(/\.$/,'')}. ${publisher}.`
  return info + (doi ? ' https://doi.org/'+doi : '')
}
export function pages(p:Project):Section[]{
  const chapters = p.sections.length ? p.sections : headings(p).map(heading=>({heading,body:''}))
  return [{heading:'Cover page', body:''}, ...chapters, {heading:'References',body:p.references.map((r,i)=>citation(r,i,p.format.citation)).join('\n\n')}]
}
export const sources:Paper[] = [
  {title:'Colorful Image Colorization',authors:'Zhang, R., Isola, P., & Efros, A. A.',year:'2016',publisher:'Computer Vision – ECCV 2016',doi:'10.1007/978-3-319-46487-9_40'},
  {title:'Image-to-Image Translation with Conditional Adversarial Networks',authors:'Isola, P., Zhu, J.-Y., Zhou, T., & Efros, A. A.',year:'2017',publisher:'IEEE Conference on Computer Vision and Pattern Recognition',doi:'10.1109/CVPR.2017.632'},
  {title:'Deep learning',authors:'LeCun, Y., Bengio, Y., & Hinton, G.',year:'2015',publisher:'Nature, 521, 436–444',doi:'10.1038/nature14539'},
  {title:'Image Quality Assessment: From Error Visibility to Structural Similarity',authors:'Wang, Z., Bovik, A. C., Sheikh, H. R., & Simoncelli, E. P.',year:'2004',publisher:'IEEE Transactions on Image Processing, 13(4), 600–612',doi:'10.1109/TIP.2003.819861'},
  {title:'An Introduction to the Kalman Filter',authors:'Welch, G., & Bishop, G.',year:'1995',publisher:'University of North Carolina at Chapel Hill, TR 95-041',doi:''},
  {title:'A Relational Model of Data for Large Shared Data Banks',authors:'Codd, E. F.',year:'1970',publisher:'Communications of the ACM, 13(6), 377–387',doi:'10.1145/362384.362685'},
  {title:'Design Science in Information Systems Research',authors:'Hevner, A. R., March, S. T., Park, J., & Ram, S.',year:'2004',publisher:'MIS Quarterly, 28(1), 75–105',doi:'10.2307/25148625'}
]
export async function search(query:string):Promise<{papers:Paper[],live:boolean}>{
  try{
    const res = await fetch('/api/search?q='+encodeURIComponent(query),{signal:AbortSignal.timeout(8500)})
    if(res.ok) return {papers:await res.json(),live:true}
  }catch{ /* Offline searches use only known records. */ }
  const terms = query.toLowerCase().match(/[a-z]{4,}/g)?.filter(t=>!['using','with','from','study','based','through'].includes(t))||[]
  const papers = sources.map(s=>({s,score:terms.filter(t=>s.title.toLowerCase().includes(t)).length})).filter(x=>x.score).sort((a,b)=>b.score-a.score).map(x=>x.s)
  return {papers,live:false}
}
