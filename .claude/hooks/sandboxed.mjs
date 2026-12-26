/**
 * Hooks run outside Claude Code's sandbox, and the checks they start execute code the agent has just
 * written: a test could read the keys. So the checks get a sandbox of their own. Unlike the one of
 * the agent's shell it lets them open local ports, which the browser checks need.
 * macOS only; elsewhere the command runs as it is.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'

const TOOL = '/usr/bin/sandbox-exec'
const text = (value) => JSON.stringify(value)

export function profile(root) {
	const home = realpathSync(homedir())
	const project = realpathSync(root)
	const folder = (path) => `(subpath ${text(path)})`
	// the last rule that matches wins
	return `(version 1)
(allow default)
(deny file-read* (regex #"/\\.env(\\.[^/]*)?$"))
(allow file-read* (regex #"/\\.env\\.example$"))
(deny file-read* ${['.ssh', '.aws', '.gnupg', '.config/gcloud', '.config/gh', '.netrc'].map((p) => folder(`${home}/${p}`)).join(' ')})
(deny file-write*)
(allow file-write* ${[project, realpathSync(tmpdir()), '/private/tmp', '/dev', `${home}/.npm/_logs`].map(folder).join(' ')})
(deny file-write* ${[`${project}/.claude`, `${project}/.git/hooks`, `${project}/.git/config`].map(folder).join(' ')})
(deny network-outbound)
(allow network-outbound (remote ip "localhost:*") (remote unix-socket))`
}

/** macOS does not start a sandbox inside another one; there the outer one already holds */
export const canSandbox = () =>
	process.platform === 'darwin' &&
	existsSync(TOOL) &&
	spawnSync(TOOL, ['-p', '(version 1)(allow default)', '/usr/bin/true']).status === 0

/** the same command, held by the sandbox where there is one */
export const sandboxed = (root, cmd, args) =>
	canSandbox() ? [TOOL, ['-p', profile(root), cmd, ...args]] : [cmd, args]
