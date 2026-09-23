#!/usr/bin/env node
/**
 * Local ↔ production closed-loop for Chrome Issues triage:
 * 1) Form fields: NumericalInput / PercentInput always resolve non-empty id+name
 * 2) CSP: production parity for script/frame/connect/style/font/form-action
 *    (Cloudflare Turnstile, Privy, ENS CCIP, form-action 'none'; no prod unsafe-eval);
 *    CRA/dev merges public/dev-csp.json ('unsafe-eval') when NODE_ENV=development
 * 3) Shared Storage: app source must not call sharedStorage / sharedStorageWorklet
 *
 * Out of first-party scope (Chromium / extension — not Uniswap app code):
 * - Extension noise (`contentscript.js` Shared Storage deprecation)
 * - Console "Node cannot be found in the current page." — Chrome DevTools ElementsPanel
 *   UIString when revealing a detached DOM node after SPA remount/portal; upstream Interface
 *   has no product API for this string (0 hits in app source). Do not patch app code for it.
 * - Chrome Issues "CSP blocks eval": production intentionally omits 'unsafe-eval'. Status
 *   "blocked" means CSP worked (iframe/extension/third-party tried eval). Do not re-add
 *   'unsafe-eval' to production csp.json to silence the Issue.
 *
 * Usage: yarn workspace @uniswap/interface verify:chrome-issues-closed-loop
 */

import { execSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { getAppsWebRoot, getRepoRootDir } from './utils/repoPaths.mjs'

const webRoot = getAppsWebRoot()
const repoRoot = getRepoRootDir()

const REQUIRED_PROD_SCRIPT_SRC = [
  "'wasm-unsafe-eval'",
  "'self'",
  'https://challenges.cloudflare.com',
]
const REQUIRED_PROD_FRAME_SRC = [
  'https://challenges.cloudflare.com',
  'https://auth.privy.io',
  'https://privy.app.uniswap.org',
]
const REQUIRED_PROD_CONNECT_SRC = [
  'https://auth.privy.io',
  'https://privy.app.uniswap.org',
  'https://dnssec-oracle.ens.domains/',
  'https://ccip-v3.ens.xyz',
  'wss://mm-sdk-relay.api.cx.metamask.io',
]
const REQUIRED_PROD_STYLE_SRC = [
  'https://fonts.gstatic.com',
  'https://fonts.gstatic.com/s/inter/v18/*',
]
const REQUIRED_PROD_FONT_SRC = ['https://fonts.gstatic.com/s/inter/v18/*']
const REQUIRED_PROD_FORM_ACTION = ["'none'"]
const FORBIDDEN_PROD_SCRIPT_SRC = ["'unsafe-eval'"]

const SHARED_STORAGE_PATTERN =
  'sharedStorage|sharedStorageWorklet|navigator\\.sharedStorage|window\\.sharedStorage'

/** First-party trees that must stay Shared Storage free. */
const SHARED_STORAGE_SCAN_ROOTS = [
  path.join(webRoot, 'src'),
  path.join(repoRoot, 'packages', 'ui', 'src'),
  path.join(repoRoot, 'packages', 'uniswap', 'src'),
]

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'))
}

function assertCspScriptSrc(errors) {
  const cspPath = path.join(webRoot, 'public', 'csp.json')
  const csp = readJson(cspPath)
  const scriptSrc = csp.scriptSrc
  if (!Array.isArray(scriptSrc)) {
    errors.push('public/csp.json scriptSrc must be an array')
    return
  }
  for (const required of REQUIRED_PROD_SCRIPT_SRC) {
    if (!scriptSrc.includes(required)) {
      errors.push(
        `public/csp.json scriptSrc missing ${required} (production parity with app.uniswap.org)`,
      )
    }
  }
  for (const forbidden of FORBIDDEN_PROD_SCRIPT_SRC) {
    if (scriptSrc.includes(forbidden)) {
      errors.push(
        `public/csp.json must not include ${forbidden} (production omits it; CRA injects only in development via index.html)`,
      )
    }
  }

  const frameSrc = csp.frameSrc
  if (!Array.isArray(frameSrc)) {
    errors.push('public/csp.json frameSrc must be an array')
  } else {
    for (const required of REQUIRED_PROD_FRAME_SRC) {
      if (!frameSrc.includes(required)) {
        errors.push(
          `public/csp.json frameSrc missing ${required} (production parity with app.uniswap.org)`,
        )
      }
    }
  }

  const connectSrc = csp.connectSrc
  if (!Array.isArray(connectSrc)) {
    errors.push('public/csp.json connectSrc must be an array')
  } else {
    for (const required of REQUIRED_PROD_CONNECT_SRC) {
      if (!connectSrc.includes(required)) {
        errors.push(
          `public/csp.json connectSrc missing ${required} (production parity with app.uniswap.org)`,
        )
      }
    }
  }

  const styleSrc = csp.styleSrc
  if (!Array.isArray(styleSrc)) {
    errors.push('public/csp.json styleSrc must be an array')
  } else {
    for (const required of REQUIRED_PROD_STYLE_SRC) {
      if (!styleSrc.includes(required)) {
        errors.push(`public/csp.json styleSrc missing ${required}`)
      }
    }
  }

  const fontSrc = csp.fontSrc
  if (!Array.isArray(fontSrc)) {
    errors.push('public/csp.json fontSrc must be an array')
  } else {
    for (const required of REQUIRED_PROD_FONT_SRC) {
      if (!fontSrc.includes(required)) {
        errors.push(`public/csp.json fontSrc missing ${required}`)
      }
    }
  }

  const formAction = csp.formAction
  if (!Array.isArray(formAction)) {
    errors.push('public/csp.json formAction must be an array')
  } else {
    for (const required of REQUIRED_PROD_FORM_ACTION) {
      if (!formAction.includes(required)) {
        errors.push(
          `public/csp.json formAction missing ${required} (production parity with app.uniswap.org)`,
        )
      }
    }
  }

  const indexHtmlPath = path.join(webRoot, 'public', 'index.html')
  const indexHtml = fs.readFileSync(indexHtmlPath, 'utf8')
  if (
    !indexHtml.includes("NODE_ENV === 'development'") ||
    !indexHtml.includes("require('./dev-csp.json')")
  ) {
    errors.push(
      "public/index.html must merge ./dev-csp.json when NODE_ENV === 'development' (CRA/webpack)",
    )
  }
  if (!indexHtml.includes('form-action <%= cspConfig.formAction.join')) {
    errors.push(
      "public/index.html must emit form-action from cspConfig.formAction (production app.uniswap.org)",
    )
  }

  // Empty object merge overlay must not wipe production scriptSrc at runtime —
  // index.html concatenates array values; non-array keys would throw. Keep shape safe.
  const devCspPath = path.join(webRoot, 'public', 'dev-csp.json')
  if (!fs.existsSync(devCspPath)) {
    errors.push("public/dev-csp.json must exist and include scriptSrc 'unsafe-eval' for CRA")
  } else {
    const devCsp = readJson(devCspPath)
    for (const [key, value] of Object.entries(devCsp)) {
      if (value != null && !Array.isArray(value)) {
        errors.push(
          `public/dev-csp.json key "${key}" must be an array (index.html uses .concat)`,
        )
      }
    }
    const devScriptSrc = devCsp.scriptSrc
    if (!Array.isArray(devScriptSrc) || !devScriptSrc.includes("'unsafe-eval'")) {
      errors.push(
        "public/dev-csp.json scriptSrc must include 'unsafe-eval' (CRA/webpack; not in production csp.json)",
      )
    }
  }
}

function assertFormFieldIdentitySource(errors) {
  const numericalPath = path.join(webRoot, 'src', 'components', 'NumericalInput.tsx')
  const percentPath = path.join(webRoot, 'src', 'components', 'PercentInput.tsx')
  const identityPath = path.join(webRoot, 'src', 'components', 'formFieldIdentity.ts')
  const sharedIdentityPath = path.join(
    repoRoot,
    'packages',
    'uniswap',
    'src',
    'utils',
    'formFieldIdentity.ts',
  )
  const limitPricePath = path.join(
    webRoot,
    'src',
    'components',
    'CurrencyInputPanel',
    'LimitPriceInputPanel',
    'LimitPriceInputPanel.tsx',
  )
  const sendRecipientPath = path.join(
    webRoot,
    'src',
    'pages',
    'Swap',
    'Send',
    'SendRecipientForm.tsx',
  )
  const addressInputPath = path.join(webRoot, 'src', 'components', 'AddressInputPanel.tsx')
  const amountInputPath = path.join(
    repoRoot,
    'packages',
    'uniswap',
    'src',
    'components',
    'CurrencyInputPanel',
    'AmountInput.tsx',
  )
  const searchInputPath = path.join(
    repoRoot,
    'packages',
    'uniswap',
    'src',
    'features',
    'search',
    'SearchTextInput.tsx',
  )
  const slippagePath = path.join(
    repoRoot,
    'packages',
    'uniswap',
    'src',
    'features',
    'transactions',
    'swap',
    'form',
    'header',
    'SwapFormSettings',
    'settingsConfigurations',
    'slippage',
    'SlippageControl',
    'SlippageControl.web.tsx',
  )
  const deadlinePath = path.join(
    repoRoot,
    'packages',
    'uniswap',
    'src',
    'features',
    'transactions',
    'swap',
    'form',
    'header',
    'SwapFormSettings',
    'settingsConfigurations',
    'deadline',
    'DeadlineControl.tsx',
  )

  for (const filePath of [numericalPath, percentPath, sendRecipientPath, addressInputPath, amountInputPath]) {
    const src = fs.readFileSync(filePath, 'utf8')
    if (!src.includes('resolveFormFieldIdentity')) {
      errors.push(`${path.relative(repoRoot, filePath)} must use resolveFormFieldIdentity`)
    }
  }

  if (!fs.existsSync(sharedIdentityPath)) {
    errors.push('packages/uniswap/src/utils/formFieldIdentity.ts missing')
  } else {
    const sharedSrc = fs.readFileSync(sharedIdentityPath, 'utf8')
    if (!sharedSrc.includes('DEFAULT_TOKEN_AMOUNT_FIELD_ID') || !sharedSrc.includes('SEND_RECIPIENT_FIELD_ID')) {
      errors.push('shared formFieldIdentity.ts missing required field id constants')
    }
  }

  const identitySrc = fs.readFileSync(identityPath, 'utf8')
  if (!identitySrc.includes('uniswap/src/utils/formFieldIdentity')) {
    errors.push('apps/web formFieldIdentity.ts must re-export from uniswap/src/utils/formFieldIdentity')
  }

  const limitSrc = fs.readFileSync(limitPricePath, 'utf8')
  if (!limitSrc.includes('id="limit-price-input"') || !limitSrc.includes('name="limit-price-input"')) {
    errors.push('LimitPriceInputPanel must set id and name on limit price NumericalInput')
  }

  for (const [filePath, needles] of [
    [searchInputPath, ['id={TestID.ExploreSearchInput}']],
    [slippagePath, ['id={TestID.SlippageInput}']],
    [deadlinePath, ['id={SWAP_DEADLINE_FIELD_ID}']],
  ]) {
    const src = fs.readFileSync(filePath, 'utf8')
    for (const needle of needles) {
      if (!src.includes(needle)) {
        errors.push(`${path.relative(repoRoot, filePath)} must include ${needle}`)
      }
    }
  }
}

function assertNoFirstPartySharedStorage(errors) {
  for (const root of SHARED_STORAGE_SCAN_ROOTS) {
    if (!fs.existsSync(root)) {
      continue
    }
    let output = ''
    try {
      output = execSync(
        `rg -n -e "${SHARED_STORAGE_PATTERN}" --glob "*.ts" --glob "*.tsx" --glob "*.js" --glob "*.jsx" "${root}"`,
        { encoding: 'utf8' },
      )
    } catch (err) {
      // rg exit 1 = no matches (success); other codes = tool failure
      if (err.status === 1) {
        continue
      }
      // Fallback when rg missing: naive scan of a few high-risk filenames is not enough —
      // try `git grep` then fail closed if neither works.
      try {
        output = execSync(
          `git -C "${repoRoot}" grep -nE "${SHARED_STORAGE_PATTERN}" -- "${path.relative(repoRoot, root).replace(/\\/g, '/')}"`,
          { encoding: 'utf8' },
        )
      } catch (gitErr) {
        if (gitErr.status === 1) {
          continue
        }
        errors.push(
          `Shared Storage scan failed for ${root}: install ripgrep (rg) or ensure git grep works (${gitErr.message})`,
        )
        continue
      }
    }
    if (output.trim()) {
      errors.push(
        `First-party Shared Storage API usage found under ${path.relative(repoRoot, root)}:\n${output.trim()}`,
      )
    }
  }
}

function main() {
  const errors = []
  assertFormFieldIdentitySource(errors)
  assertCspScriptSrc(errors)
  assertNoFirstPartySharedStorage(errors)

  if (errors.length > 0) {
    process.stderr.write(
      `FAIL chrome-issues closed-loop (${errors.length}):\n${errors.map((e) => ` - ${e}`).join('\n')}\n`,
    )
    process.exit(1)
  }

  process.stdout.write(
    [
      "OK form-field identity: NumericalInput/PercentInput/Send/Address/Amount + Search/Slippage/Deadline",
      "OK CSP: Turnstile/Privy/ENS/form-action parity; no prod unsafe-eval; CRA unsafe-eval via public/dev-csp.json",
      'OK Shared Storage: no first-party usage (extension contentscript noise out of scope)',
      'chrome Issues closed-loop: passed',
    ].join('\n') + '\n',
  )
}

main()
