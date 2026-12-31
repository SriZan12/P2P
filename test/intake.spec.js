import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import {planChoices} from '../src/plan.ts'

test.use({offline:true, serviceWorkers:'block',launchOptions:{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}})

async function open(page, description, respond) {
  const posts=[],errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const origin='http://127.0.0.1:3913'
  await page.route('**/*',async route=>{
    const r=route.request(),url=new URL(r.url())
    if(url.origin===origin){
      if(url.pathname==='/api/plan' && r.method()==='POST'){
        posts.push(r.postDataJSON())
        return respond(route,posts.at(-1))
      }
      if(url.pathname==='/'){
        const html=await readFile('dist/index.html','utf8')
        return route.fulfill({contentType:'text/html',body:html.replace('<head>','<head><meta name="p2p-local-model" content="enabled">')})
      }
      if(/^\/(mark\.svg|kathmandu\.png|assets\/[\w.-]+)$/.test(url.pathname))return route.fulfill({path:'dist'+url.pathname})
    }
    errors.push('Unexpected request')
    return route.abort()
  })
  await page.goto(origin)
  const press=name=>page.getByRole('button',{name,exact:true}).click()
  await page.getByLabel('Project title').fill('Synthetic study')
  await page.getByLabel('Project description').fill(description)
  await press('Continue')
  return {press,posts,errors}
}

test('local plan is opt-in, limited to categories and still requires approval',async ({page})=>{
  await page.setViewportSize({width:320,height:780})
  const {press,posts,errors}=await open(page,'I implemented PSNR and SSIM functions. No saved scores.',(route,input)=>route.fulfill({json:planChoices(input)[1]}))
  expect(posts).toEqual([])
  await press('Suggest a local plan')
  await press('Use local plan')
  expect(posts).toEqual([{program:'BCA',topic:'quality',need:'scores'}])
  await expect(page.getByText(planChoices(posts[0])[1].question,{exact:true})).toBeVisible()
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true)
  await press('Review outline')
  await expect(page.getByLabel('Heading 2')).toHaveValue(planChoices(posts[0])[1].method)
  await expect(page.getByRole('button',{name:'PDF'})).toHaveCount(0)
  await press('Approve & draft')
  await expect(page.getByRole('textbox',{name:planChoices(posts[0])[1].results,exact:true})).toHaveValue(/PSNR.*SSIM/)
  await press('Outline')
  await press('Remove '+planChoices(posts[0])[1].method)
  await expect(page.getByRole('alert')).toContainText('Restore Methodology')
  await expect(page.getByText('Changes since revision 1')).toBeVisible()
  await press('Restore Methodology')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await press('Approve & draft')
  await expect(page.locator('.paperHeading')).toContainText('v2')
  expect(errors).toEqual([])
})

test('cancelled or stale proposals cannot overwrite a correction and invalid replies fail closed',async({page})=>{
  let resolve
  const wait=new Promise(done=>{resolve=done})
  let n=0
  const {press,posts,errors}=await open(page,'The app restores images.',async(route,input)=>{
    n++
    if(n<3)await wait
    return route.fulfill({json:n>2?{...planChoices(input)[0],injected:true}:planChoices(input)[0]}).catch(()=>{})
  })
  await press('Suggest a local plan')
  await expect.poll(()=>posts.length).toBe(1)
  await press('Cancel plan')
  await press('Suggest a local plan')
  await expect.poll(()=>posts.length).toBe(2)
  await page.getByLabel('How did you carry out the project?').fill('I compared the records.')
  resolve()
  await press('Suggest a local plan')
  await expect(page.getByRole('alert')).toContainText('unavailable')
  await expect(page.getByText('Use local plan')).toHaveCount(0)
  await press('Review outline')
  await expect(page.getByLabel('Heading 2')).toHaveValue('Methodology')
  expect(errors).toEqual([])
})

test('training clarification retains keyboard focus and the run description across revision',async({page})=>{
  const {press,posts}=await open(page,'8,000 samples, batch size 8, 1,250 steps per epoch.')
  const note=page.locator('#loader-note')
  await expect(page.locator('.guide')).toContainText('1,000 batches')
  await note.pressSequentially('Sampler with replacement in the training log.')
  await expect(note).toBeFocused()
  await press('Review outline')
  await press('Approve & draft')
  await expect(page.getByLabel('Methodology')).toHaveValue(/1,250.*1,000[\s\S]*Sampler with replacement/)
  expect(posts).toEqual([])
})
