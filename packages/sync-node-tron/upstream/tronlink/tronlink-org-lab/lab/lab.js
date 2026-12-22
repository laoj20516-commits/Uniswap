const key='syncnode.lab.mock.v1',login=location.pathname.endsWith('/login.html');
const title=document.querySelector('h1'),info=document.querySelector('#info'),actions=document.querySelector('#actions');
function render(){
 actions.replaceChildren();
 try{
  const active=sessionStorage.getItem(key)==='LAB-001';
  title.textContent=active?'已模拟登录':login?'模拟登录':'钱包连接实验室';
  info.textContent=active?'虚构账户 LAB-001 · 仅当前标签页':login?'使用虚构账户 LAB-001 体验登录流程。':'会话未登录 · 不连接真实钱包';
  if(active||login){
   const button=document.createElement('button');
   button.textContent=active?'退出模拟登录':'Mock Login';
   button.onclick=()=>{
    try{
     if(active) sessionStorage.removeItem(key);
     else sessionStorage.setItem(key,'LAB-001');
     if(login) location.replace('./index.html'); else render();
    }catch{info.textContent='无法更新会话，请允许浏览器使用会话存储。'}
   };
   actions.append(button);
  }
  if(login||!active){
   const link=document.createElement('a');
   link.href=login?'./index.html':'./login.html';
   link.textContent=login?'返回首页':'进入模拟登录';
   if(!login)link.className='primary';
   actions.append(link);
  }
 }catch{info.textContent='会话不可用，请允许浏览器使用会话存储。'}
}
window.addEventListener('pageshow',render);

