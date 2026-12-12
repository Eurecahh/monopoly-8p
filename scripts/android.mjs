import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const sdk = process.env.ANDROID_HOME
if (!sdk || !process.env.JAVA_HOME) throw Error('请设置 ANDROID_HOME 和 JAVA_HOME。')
const tools = join(sdk, 'build-tools', '35.0.0')
const platform = relative(process.cwd(), join(sdk, 'platforms', 'android-35', 'android.jar'))
const native = 'apps/client/android'
const output = 'dist'
const apk = join(output, 'monopoly.apk')
const key = join(native, 'debug.keystore')

function run(bin, ...args) {
  const dir = ['aapt2', 'zipalign'].includes(bin) ? tools : join(process.env.JAVA_HOME, 'bin')
  execFileSync(join(dir, bin), args, { stdio: 'inherit', env: { ...process.env, LANG: 'en_US.UTF-8' } })
}

mkdirSync(output, { recursive: true })
const temp = mkdtempSync(join(output, 'android-'))
const resources = join(temp, 'res.zip')
const unsigned = join(temp, 'unsigned.apk')
const aligned = join(temp, 'aligned.apk')
const classDir = join(temp, 'com', 'monopoly8p', 'app')
const signer = join(tools, 'lib', 'apksigner.jar')
try {
  run('aapt2', 'compile', '--dir', join(native, 'res'), '-o', resources)
  run('aapt2', 'link', '-I', platform, '--manifest', join(native, 'AndroidManifest.xml'),
    '-o', unsigned, resources)
  run('javac', '-encoding', 'UTF-8', '--release', '11', '-classpath', platform, '-d', temp, join(native, 'MainActivity.java'))
  run('java', '-cp', join(tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8', '--min-api', '26',
    '--lib', platform, '--output', temp, ...readdirSync(classDir).map(file => join(classDir, file)))
  // On Windows, aapt2 -A writes backslashes into nested asset paths.
  cpSync('apps/client/dist', join(temp, 'assets'), { recursive: true })
  run('jar', 'uf', unsigned, '-C', temp, 'classes.dex', '-C', temp, 'assets')
  run('zipalign', '4', unsigned, aligned)
  if (!existsSync(key)) {
    run('keytool', '-genkeypair', '-keystore', key, '-alias', 'androiddebugkey', '-storepass', 'android',
      '-keypass', 'android', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000', '-dname', 'CN=Android Debug')
  }
  run('java', '-jar', signer, 'sign', '--ks', key, '--ks-pass', 'pass:android', '--v4-signing-enabled', 'false', '--out', apk, aligned)
  run('java', '-jar', signer, 'verify', '--verbose', apk)
  run('zipalign', '-c', '4', apk)
  console.log(resolve(apk))
} finally {
  rmSync(temp, { recursive: true })
}
