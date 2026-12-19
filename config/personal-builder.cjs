module.exports = {
  appId: 'local.orca.personal',
  // Installer metadata only. The prepackaged app keeps the shared runtime name "orca".
  extraMetadata: { name: 'OrcaPersonal', version: process.env.VERSION },
  productName: 'Orca Personal',
  directories: { output: 'dist/installer', buildResources: 'resources/build' },
  win: { target: 'nsis', executableName: 'Orca Personal', icon: 'resources/build/icon.ico' },
  nsis: {
    oneClick: true,
    include: 'config/nsis/personal.nsh',
    perMachine: false,
    runAfterFinish: false,
    artifactName: 'Orca-Personal-${version}-x64.exe',
    deleteAppDataOnUninstall: false
  },
  publish: null
}
