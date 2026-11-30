import { spawn } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

const API_HOST = '127.0.0.1'
const API_PORT = 8765
const projectRoot = fileURLToPath(new URL('..', import.meta.url))

// A CLI roda atrás de uma ponte local (§ src/publiceye/server.py).
const apiProxy = {
  '/api': `http://${API_HOST}:${API_PORT}`,
}

function resolvePython(): string {
  if (process.env.PUBLICEEYE_PYTHON) return process.env.PUBLICEEYE_PYTHON
  const candidates = [
    resolve(projectRoot, '.venv/Scripts/python.exe'),
    resolve(projectRoot, '.venv/bin/python'),
  ]
  return candidates.find((candidate) => existsSync(candidate)) ?? 'python'
}

async function apiIsUp(): Promise<boolean> {
  try {
    const res = await fetch(`http://${API_HOST}:${API_PORT}/api/health`, {
      signal: AbortSignal.timeout(800),
    })
    return res.ok
  } catch {
    return false
  }
}

/** Sobe a ponte Python junto com o Vite, se ela ainda não estiver ativa. */
function publiceyeApi(): Plugin {
  let child: ChildProcess | null = null

  const start = async () => {
    if (await apiIsUp()) return
    const python = resolvePython()
    child = spawn(python, ['-m', 'publiceye.server'], {
      cwd: projectRoot,
      stdio: 'inherit',
      env: process.env,
    })
    child.on('error', (error) => {
      console.error(`[api] não consegui iniciar "${python}": ${error.message}`)
    })
    child.on('exit', (code) => {
      if (code && code !== 0) {
        console.error(
          `[api] a ponte encerrou (código ${code}). Rode "npm run api" para ver o erro.`,
        )
      }
    })
  }

  const stop = () => {
    child?.kill()
    child = null
  }

  return {
    name: 'publiceye-api',
    configureServer(server) {
      void start()
      server.httpServer?.on('close', stop)
    },
    configurePreviewServer(server) {
      void start()
      server.httpServer?.on('close', stop)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), publiceyeApi()],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
})
