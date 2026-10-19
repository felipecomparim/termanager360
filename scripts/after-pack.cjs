const { chmod, access } = require('node:fs/promises')
const { join } = require('node:path')

// Runs before signing: node-pty's helper must be executable outside app.asar.
module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'darwin') return
  const arch = { 1: 'x64', 3: 'arm64' }[context.arch]
  if (!arch) throw new Error('macOS: build x64 or arm64 separately')
  const nativeDir = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`,
    'Contents', 'Resources', 'app.asar.unpacked', 'node_modules', 'node-pty', 'prebuilds', `darwin-${arch}`)
  await access(join(nativeDir, 'pty.node'))
  await chmod(join(nativeDir, 'spawn-helper'), 0o755)
}
