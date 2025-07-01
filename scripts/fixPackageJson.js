// 自动校验并修复所有 package.json 的 JSON 格式，并增强规范化
// 用法：node scripts/fixPackageJson.js

const fs = require('fs');
const path = require('path');

// 常用字段排序优先级
const FIELD_ORDER = [
  'name', 'version', 'private', 'description', 'keywords', 'author', 'license',
  'main', 'module', 'types', 'exports', 'files', 'bin', 'scripts', 'dependencies',
  'devDependencies', 'peerDependencies', 'optionalDependencies', 'resolutions',
  'engines', 'repository', 'bugs', 'homepage', 'publishConfig', 'sideEffects'
];

function getAllPackageJsons(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const filePath = path.join(dir, file);
    // 跳过 node_modules
    if (file === 'node_modules') continue;
    if (fs.statSync(filePath).isDirectory()) {
      results = results.concat(getAllPackageJsons(filePath));
    } else if (file === 'package.json') {
      // 跳过 src 目录下的 package.json
      if (/\\src\\|\/src\//.test(filePath)) continue;
      results.push(filePath);
    }
  }
  return results;
}

function sortFields(obj) {
  const sorted = {};
  for (const key of FIELD_ORDER) {
    if (key in obj) sorted[key] = obj[key];
  }
  for (const key of Object.keys(obj)) {
    if (!(key in sorted)) sorted[key] = obj[key];
  }
  return sorted;
}

function fixJsonFile(filePath, isRoot) {
  let content = '';
  try {
    content = fs.readFileSync(filePath, 'utf8');
    let obj = JSON.parse(content);
    // 自动去重 private 字段
    if (Array.isArray(obj.private)) {
      obj.private = true;
    }
    // resolutions 只保留在根目录
    if (!isRoot && obj.resolutions) {
      delete obj.resolutions;
      console.log(`已删除子目录 resolutions 字段: ${filePath}`);
    }
    // 字段排序
    obj = sortFields(obj);
    fs.writeFileSync(filePath, JSON.stringify(obj, null, 2));
    return true;
  } catch (e) {
    // 尝试用正则去除多余逗号
    let fixed = content.replace(/,\s*([}\]])/g, '$1');
    try {
      let obj = JSON.parse(fixed);
      if (Array.isArray(obj.private)) {
        obj.private = true;
      }
      if (!isRoot && obj.resolutions) {
        delete obj.resolutions;
        console.log(`已删除子目录 resolutions 字段: ${filePath}`);
      }
      obj = sortFields(obj);
      fs.writeFileSync(filePath, JSON.stringify(obj, null, 2));
      console.log(`已修复格式: ${filePath}`);
      return true;
    } catch (e2) {
      console.error(`无法自动修复: ${filePath}，请手动检查！`);
      return false;
    }
  }
}

const root = path.resolve(__dirname, '..');
const allPkgs = getAllPackageJsons(root);
let allValid = true;
for (const pkgPath of allPkgs) {
  const isRoot = path.resolve(pkgPath) === path.resolve(root, 'package.json');
  if (!fixJsonFile(pkgPath, isRoot)) {
    allValid = false;
  }
}
if (allValid) {
  console.log('所有 package.json 均为合法且规范的 JSON');
} else {
  console.warn('部分 package.json 仍有格式错误，请手动修复！');
}
