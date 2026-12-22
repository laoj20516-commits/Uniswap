const menuBtn = document.getElementById('menuBtn')
if (menuBtn) {
  menuBtn.addEventListener('click', () => {
    const nav = document.querySelector('.nav-desktop')
    if (!nav) return
    const open = nav.style.display === 'flex'
    nav.style.display = open ? 'none' : 'flex'
    nav.style.flexDirection = 'column'
    nav.style.position = 'absolute'
    nav.style.right = '1rem'
    nav.style.top = '4.5rem'
    nav.style.background = 'rgba(10,40,120,0.95)'
    nav.style.padding = '1rem'
    nav.style.borderRadius = '12px'
    nav.style.zIndex = '20'
  })
}
