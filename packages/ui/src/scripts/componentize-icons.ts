/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable no-console */
/* eslint-disable no-useless-escape */
/**
 * SVG → Tamagui icon codegen.
 *
 * Production contract (aligned with checked-in icons + {@link createIcon}):
 * - Runtime props / typing live in `createIcon` (`CreateIconGetIconProps` = `SvgProps` + ref).
 * - Generated files must **not** import `prop-types` or unused `SvgProps` — those were never
 *   wired (`Icon.propTypes` never set); TypeScript via `createIcon` is the official standard.
 * - Import only the `react-native-svg` primitives actually present in the SVG (tree-shakeable).
 */
import camelcase from 'camelcase'
import { load } from 'cheerio'
import fse from 'fs-extra'
import fs from 'node:fs'
import path, { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { format } from 'prettier'
import {
  buildReactNativeSvgImportBlock,
  collectSvgImportSpecifiers,
} from 'ui/src/scripts/componentize-icons.imports'

// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import uppercamelcase from 'uppercamelcase'

const { ensureDirSync } = fse
const { existsSync, readFileSync, readdirSync, writeFileSync } = fs

const __dirname = dirname(fileURLToPath(import.meta.url))

interface DirectoryPair {
  input: string
  output: string
}

async function run(): Promise<void> {
  const skipExisting = process.argv.includes('--skip-existing')
  const srcDir = join(__dirname, '..')
  const assetsDir = join(srcDir, 'assets')

  const svgDirPairs: DirectoryPair[] = [
    {
      input: join(assetsDir, 'icons'),
      output: join(srcDir, 'components', 'icons'),
    },
    {
      input: join(assetsDir, 'logos', 'svg'),
      output: join(srcDir, 'components', 'logos'),
    },
  ]

  let conversionFailures = 0
  for (const dirPair of svgDirPairs) {
    conversionFailures += await createSVGComponents(dirPair, skipExisting)
  }

  if (conversionFailures > 0) {
    console.error(`build:icons failed: ${conversionFailures} SVG conversion error(s)`)
    process.exitCode = 1
  }
}

async function createSVGComponents(dirs: DirectoryPair, skipExisting: boolean): Promise<number> {
  ensureDirSync(dirs.output)

  let indexFile = ``
  let conversionFailures = 0
  const fileNames = readdirSync(dirs.input).filter((name) => name.endsWith('.svg'))

  for (const fileName of fileNames) {
    const className = generateClassName(fileName)
    const inputPath = join(dirs.input, fileName)
    const outputPath = path.join(dirs.output, `${className}.tsx`)

    indexFile += `\nexport * from './${className}'`

    if (skipExisting && existsSync(outputPath)) {
      continue
    }

    const svg = readFileSync(inputPath, 'utf-8')
    const element = await generateSVGComponent(svg, fileName)
    if (element) {
      console.log(`🦄 ${fileName}`)
      writeFileSync(outputPath, element, 'utf-8')
    } else {
      conversionFailures += 1
    }
  }

  console.log('Writing index file...')
  const formattedIndex = await prettierFormat(indexFile)
  writeFileSync(join(dirs.output, 'exported.ts'), formattedIndex, 'utf-8')
  return conversionFailures
}

async function generateSVGComponent(svg: string, fileName: string): Promise<string | undefined> {
  try {
    const element = generateSVGComponentString(svg, fileName)
    return await prettierFormat(element)
  } catch (err) {
    console.log(`Error converting icon: ${fileName}: ${(err as any).message}`)
    return undefined
  }
}

function generateSVGComponentString(svg: string, fileName: string): string {
  const $ = load(svg, {
    xmlMode: true,
  })

  const className = generateClassName(fileName)
  const tagNames: string[] = []
  $('*').each((_, el: any) => {
    if (typeof el.name === 'string') {
      tagNames.push(el.name)
    }
  })
  const importSpecs = collectSvgImportSpecifiers(tagNames)

  // Because CSS does not exist on Native platforms
  // We need to duplicate the styles applied to the
  // SVG to its children
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const svgAttribs = $('svg')[0]!.attribs
  delete svgAttribs.xmlns
  const attribsOfInterest: Record<string, any> = {}

  Object.keys(svgAttribs).forEach((key) => {
    if (
      ![
        'height',
        'width',
        'viewBox',
        'fill',
        'stroke-width',
        'stroke-linecap',
        'stroke-linejoin',
      ].includes(key)
    ) {
      attribsOfInterest[key] = svgAttribs[key]
    }
  })

  $('*').each((_, el: any) => {
    Object.keys(el.attribs).forEach((x) => {
      if (x.includes('-')) {
        $(el).attr(camelcase(x), el.attribs[x]).removeAttr(x)
      }
      if (x === 'stroke') {
        $(el).attr(x, 'currentColor')
      }
    })

    if (el.name !== 'svg') {
      Object.keys(attribsOfInterest).forEach((key) => {
        $(el).attr(camelcase(key), attribsOfInterest[key])
      })
    }

    if (el.name === 'svg') {
      $(el).attr('otherProps', '...')
    }
  })

  const parsedSvgToReact = $('svg')
    .toString()
    .replace(/ class=\"[^\"]+\"/g, '')
    .replace(/ version=\"[^\"]+\"/g, '')
    .replace(/width="[0-9]+"/, '')
    .replace(/height="[0-9]+"/, '')
    .replace('<svg', '<Svg')
    .replace('</svg', '</Svg')
    .replace(new RegExp('<circle', 'g'), '<_Circle')
    .replace(new RegExp('</circle', 'g'), '</_Circle')
    .replace(new RegExp('<ellipse', 'g'), '<Ellipse')
    .replace(new RegExp('</ellipse', 'g'), '</Ellipse')
    .replace(new RegExp('<g', 'g'), '<G')
    .replace(new RegExp('</g', 'g'), '</G')
    .replace(new RegExp('<linear-gradient', 'g'), '<LinearGradient')
    .replace(new RegExp('</linear-gradient', 'g'), '</LinearGradient')
    .replace(new RegExp('<radial-gradient', 'g'), '<RadialGradient')
    .replace(new RegExp('</radial-gradient', 'g'), '</RadialGradient')
    .replace(new RegExp('<path', 'g'), '<Path')
    .replace(new RegExp('</path', 'g'), '</Path')
    .replace(new RegExp('<line', 'g'), '<Line')
    .replace(new RegExp('</line', 'g'), '</Line')
    .replace(new RegExp('<polygon', 'g'), '<Polygon')
    .replace(new RegExp('</polygon', 'g'), '</Polygon')
    .replace(new RegExp('<polyline', 'g'), '<Polyline')
    .replace(new RegExp('</polyline', 'g'), '</Polyline')
    .replace(new RegExp('<rect', 'g'), '<Rect')
    .replace(new RegExp('</rect', 'g'), '</Rect')
    .replace(new RegExp('<symbol', 'g'), '<Symbol')
    .replace(new RegExp('</symbol', 'g'), '</Symbol')
    .replace(new RegExp('<text', 'g'), '<_Text')
    .replace(new RegExp('</text', 'g'), '</_Text')
    .replace(new RegExp('<use', 'g'), '<Use')
    .replace(new RegExp('</use', 'g'), '</Use')
    .replace(new RegExp('<defs', 'g'), '<Defs')
    .replace(new RegExp('</defs', 'g'), '</Defs')
    .replace(new RegExp('<stop', 'g'), '<Stop')
    .replace(new RegExp('</stop', 'g'), '</Stop')
    .replace(new RegExp('<clipPath', 'g'), '<ClipPath')
    .replace(new RegExp('</clipPath', 'g'), '</ClipPath')
    .replace(new RegExp('px', 'g'), '')

  const foundFills = Array.from(parsedSvgToReact.matchAll(/fill="(#[a-z0-9]+)"/gi)).flat()
  const defaultFill = foundFills[1]

  // Match checked-in production icons: no prop-types; props typed by createIcon(getIcon).
  return `
${buildReactNativeSvgImportBlock(importSpecs)}

// eslint-disable-next-line no-relative-import-paths/no-relative-import-paths
import { createIcon } from '../factories/createIcon'

export const [${className}, Animated${className}] = createIcon({
name: '${className}',
getIcon: (props) => (
  ${parsedSvgToReact.replace('otherProps="..."', '{...props}')}
),
${defaultFill ? `defaultFill: '${defaultFill}'` : ''}
})
`
    .replace(/fill="(#[a-z0-9]+)"/gi, `fill="currentColor"`)
    .replace(/xmlns:xlink="http:\/\/www\.w3\.org\/1999\/xlink"/g, '')
    .replace(/xlink:href/g, 'xlinkHref')
}

function generateClassName(fileName: string): string {
  return uppercamelcase(path.basename(fileName, '.svg')) as string
}

const configPath = path.resolve(__dirname, '../../../../.prettierrc')
const config = JSON.parse(readFileSync(configPath, 'utf-8'))

async function prettierFormat(source: string): Promise<string> {
  const formattedOnce = await format(source, {
    ...config,
    organizeImportsSkipDestructiveCodeActions: true,
    parser: 'typescript',
  })
  return await format(formattedOnce, {
    ...config,
    parser: 'typescript',
  })
}

const isDirectRun = process.argv.some((arg) =>
  arg.replace(/\\/g, '/').endsWith('/componentize-icons.ts'),
)

if (isDirectRun) {
  run().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
