const panel = document.querySelector('#simulation')
const result = document.querySelector('#result')
const labels = {
  IDLE:'可启动', WAITING:'等待模拟持有人确认', REJECTED:'模拟拒绝', EXPIRED:'模拟请求已过期',
  COMPLETED:'虚拟交易已验证', DISCONNECTED:'实验已断开', FAILED:'实验异常，请新建一轮'
}
let current, busy=false, timer
async function sync(action) {
  if (busy) return
  busy=true
  clearTimeout(timer)
  for (const button of panel.querySelectorAll('button')) button.disabled=true
  try {
    if (action) {
      const response=await fetch('/simulation',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,id:current.id})})
      if (!response.ok) throw Error('conflict')
    }
    const response=await fetch('/simulation',{cache:'no-store'})
    if (!response.ok) throw Error('offline')
    current=await response.json()
    result.textContent=labels[current.stage] || '状态未知'
    const {id,...safe}=current
    document.querySelector('#trace').textContent=JSON.stringify(safe,null,2)
    const allowed=current.stage==='WAITING' ? ['approve','reject','disconnect'] :
      current.stage==='IDLE' ? ['start'] : ['restart']
    for (const button of panel.querySelectorAll('[data-act]')) button.disabled=!allowed.includes(button.dataset.act)
    document.querySelector('#export').disabled=false
    if (current.stage==='WAITING') timer=setTimeout(()=>sync(),350)
  } catch {
    current=null
    document.querySelector('#trace').textContent=''
    result.textContent='实验服务中断或请求冲突，请刷新实验状态。'
  } finally {
    busy=false
    document.querySelector('#recover').disabled=false
  }
}
panel.addEventListener('click',event=>{
  const button=event.target
  if (button.id==='export' && current) {
    const {id,...safe}=current
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([JSON.stringify(safe,null,2)],{type:'application/json'}))
    link.download='LAB-152.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  } else if (button.tagName==='BUTTON') void sync(button.dataset.act)
})
void sync()
