import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'

test.beforeEach(async ({page})=>{
  await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:18782'
    ? route.continue() : route.abort())
  await page.goto('/')
  const reset=page.locator('[data-act=restart]')
  await expect(page.locator('#result')).not.toBeEmpty()
  if (await reset.isEnabled()) await reset.click()
  await expect(page.locator('[data-act=start]')).toBeEnabled()
})

for (const [action,expected] of [['approve','COMPLETED'],['reject','REJECTED'],['disconnect','DISCONNECTED'],['timeout','EXPIRED']]) {
  test('LAB '+action,async ({page})=>{
    await page.locator('[data-act=start]').click()
    await expect(page.locator('#result')).toContainText('等待')
    if (action==='approve') await page.reload()
    if (action!=='timeout') await page.locator('[data-act='+action+']').click()
    await expect(page.locator('#trace')).toContainText(expected)
    const download=page.waitForEvent('download')
    await page.locator('#export').click()
    const data=JSON.parse(await readFile(await (await download).path(),'utf8'))
    expect(data.stage).toBe(expected)
    expect(data.scope).toBe('LAB_ONLY')
    expect(data.balance).toBe(action==='approve'?990:1000)
    expect(data.realBlockchain).toBe(false)
    expect(data.auditValid).toBe(true)
    expect(data).not.toHaveProperty('id')
    if(action==='approve') expect(data.history.map((row:{stage:string})=>row.stage)).toEqual(
      ['CONNECTED','MOCK_OWNER','WAITING','PROCESSING','BOUND_LAB','MOCK_VAULT_VERIFIED','APPROVED_LAB','ACTIVE3','SIGNER_S','COMPLETED'])
  })
}
test('service interruption and manual recovery',async({page})=>{
  await page.route('**/simulation',route=>route.abort())
  await page.locator('#recover').click()
  await expect(page.locator('#result')).toContainText('中断')
  await page.unroute('**/simulation')
  await page.locator('#recover').click()
  await expect(page.locator('#result')).toContainText('可启动')
})
test('duplicate decision and stale run rejected',async({page})=>{
  const result=await page.evaluate(async()=>{
    const read=async()=> (await fetch('/simulation')).json()
    const {id}=await read()
    const post=async(action:string)=>(await fetch('/simulation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id})})).status
    await post('start')
    const codes=await Promise.all([post('approve'),post('approve')])
    const {balance}=await read()
    await post('restart')
    return {codes:codes.sort(),balance,old:await post('approve')}
  })
  expect(result).toEqual({codes:[200,400],balance:990,old:400})
})
