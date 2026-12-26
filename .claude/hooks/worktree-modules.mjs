#!/usr/bin/env node
/**
 * SessionStart: `claude --worktree name` gives a task its own copy of the code but no node_modules.
 * Copies them from the main checkout: on macOS copy-on-write, so it takes seconds and no disk.
 * A symlink would not do: the sandbox allows writing only inside the worktree.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()
const target = join(root, 'node_modules')
if (existsSync(target)) process.exit(0)
const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim()
const main = dirname(common)
const lock = (dir) => readFileSync(join(dir, 'package-lock.json'), 'utf8')
if (main === root || !existsSync(join(main, 'node_modules'))) process.exit(0)
if (lock(main) !== lock(root)) {
	console.log('This worktree has other dependencies than the main checkout: run npm ci before the checks.')
	process.exit(0)
}
execFileSync('cp', [process.platform === 'darwin' ? '-cR' : '-R', join(main, 'node_modules'), target])
