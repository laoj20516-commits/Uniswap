import os, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright
base='http://127.0.0.1:18782'
p=subprocess.Popen(['node','dist/server.js'],env={**os.environ,'PORT':'18782','LAB_DB':':memory:','HOST':'127.0.0.1'},stdout=subprocess.DEVNULL)
try:
 for i in range(50):
  try: urllib.request.urlopen(base,timeout=1); break
  except OSError: time.sleep(.1)
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
  page=browser.new_page();page.on('dialog',lambda d:d.accept());page.goto(base)
  def action(button,expected):
   with page.expect_response(lambda r:r.url.endswith('/api/status')): page.locator('#'+button).click()
   page.wait_for_function('(v)=>document.querySelector("#status").textContent.includes(v)',arg=expected)
   print('PASS',button,expected)
  action('connect','"connected": true');action('auth','"authenticated": true');action('prepare','"active": false');action('approve','"active": true');action('spend','"balance": 990');action('revoke','"active": false');action('disconnect','"connected": false');browser.close()
finally:
 p.terminate();p.wait(timeout=5)
