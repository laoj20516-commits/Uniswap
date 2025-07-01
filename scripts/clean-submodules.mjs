// scripts/clean-submodules.mjs
import fs from 'fs'
import path from 'path'

const ROOT = path.resolve('./')

// 删除 .gitmodules 文件
const gitmodules = path.join(ROOT, '.gitmodules')
if (fs.existsSync(gitmodules)) {
  fs.unlinkSync(gitmodules)
  console.log('🗑️ 已删除 .gitmodules')
}

// 清理 packages/* 下残留 .git 子模块
const packagesPath = path.join(ROOT, 'packages')
fs.readdirSync(packagesPath).forEach(dir => {
  const gitPath = path.join(packagesPath, dir, '.git')
  if (fs.existsSync(gitPath)) {
    fs.rmSync(gitPath, { recursive: true, force: true })
    console.log(`🧹 清理残留 .git 子模块: packages/${dir}/.git`)
  }
})

console.log('✅ 子模块清理完成。')
