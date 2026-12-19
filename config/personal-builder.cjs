module.exports = {
  appId: 'local.orca.personal',
  productName: 'Orca Personal',
  directories: { output: 'dist/installer', buildResources: 'resources/build' },
  win: { target: 'nsis', executableName: 'Orca Personal', icon: 'resources/build/icon.ico' },
  nsis: {
    oneClick: true,
    perMachine: false,
    runAfterFinish: false,
    artifactName: 'Orca-Personal-${version}-x64.exe',
    deleteAppDataOnUninstall: false
  },
  publish: null
}
