import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import asar from '@electron/asar'
import * as pe from 'resedit'

const source = process.argv[2] ?? path.join(process.env.LOCALAPPDATA, 'Programs/orca/resources')
const repository = process.env.GITHUB_REPOSITORY
const publicKey = process.env.PERSONAL_PUBLIC_KEY
assert.ok(
  repository && /^[\w-]+\/[\w.-]+$/.test(repository) && repository.toLowerCase() !== 'stablyai/orca'
)
assert.ok(publicKey?.startsWith('-----BEGIN PUBLIC KEY-----'))
const archive = path.join(source, 'app.asar')
const pkg = JSON.parse(asar.extractFile(archive, 'package.json'))
assert.equal(pkg.version, JSON.parse(fs.readFileSync('package.json')).version)
assert.match(process.env.VERSION ?? '', /^\d+\.\d+\.\d+$/)
pkg.version = process.env.VERSION
const dest = `dist/Orca-Personal-${pkg.version}-win-x64`
const stage = fs.mkdtempSync('out/personal-')
const resources = path.join(dest, 'resources')
assert.ok(!fs.existsSync(dest), 'Choose a fresh output directory')
fs.mkdirSync(resources, { recursive: true })
for (const file of fs.readdirSync('node_modules/electron/dist')) {
  if (file === 'resources' || file === 'electron.exe') {
    continue
  }
  fs.cpSync(
    `node_modules/electron/dist/${file}`,
    path.join(dest, file.replace('electron_wer.dll', 'Orca Personal_wer.dll')),
    { recursive: true }
  )
}
const exe = pe.NtExecutable.from(fs.readFileSync('node_modules/electron/dist/electron.exe'), {
  ignoreCert: true
})
const res = pe.NtExecutableResource.from(exe)
const icons = pe.Data.IconFile.from(fs.readFileSync('resources/build/icon.ico'))
for (const group of pe.Resource.IconGroupEntry.fromEntries(res.entries)) {
  pe.Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    group.id,
    group.lang,
    icons.icons.map((i) => i.data)
  )
}
for (const v of pe.Resource.VersionInfo.fromEntries(res.entries)) {
  for (const lang of v.getAllLanguagesForStringValues()) {
    v.setStringValues(lang, {
      CompanyName: 'Personal build',
      ProductName: 'Orca Personal',
      FileDescription: 'Orca Personal',
      OriginalFilename: 'Orca Personal.exe',
      ProductVersion: pkg.version
    })
  }
  v.outputToResourceEntries(res.entries)
}
res.outputResource(exe)
fs.writeFileSync(path.join(dest, 'Orca Personal.exe'), Buffer.from(exe.generate()))
for (const file of fs.readdirSync(source)) {
  if (/^(app[.-]|node-compile-cache|windows-update-origin)/.test(file)) {
    continue
  }
  fs.cpSync(path.join(source, file), path.join(resources, file), { recursive: true })
}
fs.copyFileSync(
  'native/windows-cli-launcher/.build/orca.exe',
  path.join(resources, 'bin', 'orca.exe')
)
fs.writeFileSync(
  path.join(resources, 'personal-channel.json'),
  JSON.stringify({ repository, publicKey })
)
fs.writeFileSync(
  path.join(resources, 'app-update.yml'),
  JSON.stringify({
    provider: 'generic',
    url: `https://github.com/${repository}/releases/latest/download`,
    channel: 'stable',
    updaterCacheDirName: 'orca-personal-updater'
  })
)
function keepRuntime(file) {
  const relative = file.split(path.sep).join('/')
  return !['out/renderer/assets', 'out/main/chunks', 'out/preload'].some(
    (prefix) => relative === prefix || relative.startsWith(`${prefix}/`)
  )
}
fs.cpSync(`${archive}.unpacked`, stage, {
  recursive: true,
  filter: (file) => keepRuntime(path.relative(`${archive}.unpacked`, file))
})
function copyPacked(files, dir = '') {
  for (const [name, item] of Object.entries(files)) {
    const file = path.join(dir, name)
    if (!keepRuntime(file)) {
      continue
    }
    if (item.files) {
      copyPacked(item.files, file)
    } else if (!item.unpacked) {
      fs.mkdirSync(path.dirname(path.join(stage, file)), { recursive: true })
      fs.writeFileSync(path.join(stage, file), asar.extractFile(archive, file))
    }
  }
}
copyPacked(asar.getRawHeader(archive).header.files)
delete pkg.orcaSigningProvider
// Electron derives its initial profile and session paths from the upstream package name.
assert.equal(pkg.name, 'orca')
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify(pkg))
for (const section of ['main', 'preload', 'renderer']) {
  const target = path.join(stage, 'out', section)
  fs.cpSync(`out/${section}`, target, {
    recursive: true,
    filter: (f) => !f.endsWith('.map') && !f.endsWith('.vite')
  })
}
// The native launcher and Node-mode CLI both read the unpacked output version.
const cliMetadata = path.join(stage, 'out', 'package.json')
const metadata = JSON.parse(fs.readFileSync(cliMetadata, 'utf8'))
fs.writeFileSync(cliMetadata, JSON.stringify({ ...metadata, version: pkg.version }))
await asar.createPackageWithOptions(stage, path.join(resources, 'app.asar'), {
  unpackDir: '{out,resources}/**',
  unpack: '**/out/package.json',
  dot: true
})
assert.ok(fs.existsSync(path.join(resources, 'app.asar.unpacked/out/cli/index.js')))
console.log(dest)
