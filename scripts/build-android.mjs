import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Builds the Android app:
 *   1. type-checks and bundles the web app into `dist/`
 *   2. writes the runtime config script the page expects
 *   3. keeps the Android `versionName` / `versionCode` in sync with package.json
 *   4. copies the bundle into the native project (`cap sync android`)
 *   5. optionally runs Gradle to produce a debug APK (`--apk`) or an
 *      unsigned release APK (`--release-apk`)
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
const rootDir = resolve(__dirname, '..')
const androidDir = resolve(rootDir, 'android')
const isWindows = process.platform === 'win32'

const pkg = JSON.parse(await readFile(resolve(rootDir, 'package.json'), 'utf8'))
const version = typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '1.0.0'

const run = (args, options = {}) => {
  execFileSync(args[0], args.slice(1), { cwd: rootDir, stdio: 'inherit', ...options })
}

const runNode = (script, args = []) => {
  run([process.execPath, resolve(rootDir, script), ...args])
}

// Android versionCode must be a positive integer that never decreases between releases.
const [major = 0, minor = 0, patch = 0] = version.split('.').map((part) => Number.parseInt(part, 10) || 0)
const versionCode = major * 10000 + minor * 100 + patch

runNode('node_modules/typescript/bin/tsc', ['-b'])
runNode('node_modules/vite/bin/vite.js', ['build'])

await writeFile(resolve(rootDir, 'dist/bwf-config.js'), 'window.__BWF_INITIAL_URL__ = "";\n', 'utf8')

const buildGradlePath = resolve(androidDir, 'app/build.gradle')
const buildGradle = await readFile(buildGradlePath, 'utf8')
const syncedGradle = buildGradle
  .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
  .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`)
if (syncedGradle !== buildGradle) {
  await writeFile(buildGradlePath, syncedGradle, 'utf8')
}

runNode('node_modules/@capacitor/cli/bin/capacitor', ['sync', 'android'])

console.log(`Android project synced (version ${version}, versionCode ${versionCode}).`)

const gradleWrapper = isWindows ? 'gradlew.bat' : './gradlew'
const buildDebugApk = process.argv.includes('--apk')
const buildReleaseApk = process.argv.includes('--release-apk')

if (buildDebugApk || buildReleaseApk) {
  await mkdir(androidDir, { recursive: true })
  if (buildDebugApk) {
    run([gradleWrapper, 'assembleDebug'], { cwd: androidDir })
    console.log(`Debug APK: ${resolve(androidDir, `app/build/outputs/apk/debug/bwf-match-schedule-${version}-debug.apk`)}`)
  }
  if (buildReleaseApk) {
    // Without a signingConfig the release build type emits an unsigned APK,
    // ready for manual signing (apksigner / Android Studio).
    run([gradleWrapper, 'assembleRelease'], { cwd: androidDir })
    console.log(
      `Unsigned release APK: ${resolve(androidDir, `app/build/outputs/apk/release/bwf-match-schedule-${version}-release-unsigned.apk`)}`,
    )
  }
} else {
  console.log('Run with --apk for a debug APK, --release-apk for an unsigned release APK,')
  console.log('or open the android/ folder in Android Studio.')
}
