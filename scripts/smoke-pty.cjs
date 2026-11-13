const { createRequire } = require('node:module')
const { resolve } = require('node:path')
const requireApp = createRequire(resolve(process.argv[2], 'package.json'))
const pty = requireApp('node-pty')

async function check(shell) {
  await new Promise((resolveCheck, reject) => {
    let output = ''
    const proc = pty.spawn(shell, ['-l', '-c', 'printf TM360_PTY_OK'], {
      name: 'xterm-256color', cols: 80, rows: 24, cwd: process.env.HOME, env: process.env
    })
    const timer = setTimeout(() => {
      proc.kill()
      reject(new Error(`${shell}: timed out`))
    }, 15000)
    proc.onData(data => { output += data })
    proc.onExit(({ exitCode }) => {
      clearTimeout(timer)
      if (exitCode === 0 && output.includes('TM360_PTY_OK')) resolveCheck()
      else reject(new Error(`${shell}: exit ${exitCode}: ${output}`))
    })
  })
  console.log(`${shell}: packaged PTY OK`)
}

;(async () => {
  const { existsSync } = require('node:fs')
  if (existsSync('/bin/zsh')) await check('/bin/zsh')
  if (existsSync('/bin/bash')) await check('/bin/bash')
})().catch(error => { console.error(error); process.exitCode = 1 })
