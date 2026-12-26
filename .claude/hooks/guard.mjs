#!/usr/bin/env node
/**
 * PreToolUse: stops the actions that cannot be undone by `git checkout`.
 * deny — never from an agent; ask — a person decides (in unattended runs «ask» means no).
 * The Bash patterns catch honest mistakes, not a determined bypass. What holds regardless of the
 * command: the sandbox in settings.json hides .env files, and verify compares applied migrations.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { isAbsolute, matchesGlob, relative, resolve } from 'node:path'

const PROD_REF = 'iwghettslvobzcckvoth'
const SECRET = /(^|[\s"'=/<>])\.env(?!\.example)(\.[\w*-]+|[*?]\S*)?(?=$|[\s"';|&<>)])/
const SECRET_FILES = ['.env', '.env.local', '.env.development', '.env.production']
export const MIGRATION = /^supabase\/migrations\/.+\.sql$/
/** the rules the agent is judged by: changing them is a person's call */
export const RULES = /^(\.claude\/|\.github\/|harness\/|biome\.json$|vitest\.config\.ts$|tsconfig[\w.]*\.json$)/
const DB_WRITE =
	/__(apply_migration|execute_sql|deploy_edge_function|create_edge_function_secret|(create|delete|merge|rebase|reset)_branch|(pause|restore|create)_project|run_notebook)$/

const BASH = [
	['deny', /\bsupabase\s+(db\s+(push|reset)|migration\s+(up|repair)|functions\s+deploy|secrets)\b/, 'Database and function deploys are done by a person.'],
	['deny', new RegExp(PROD_REF), 'This is the production Supabase project.'],
	['deny', /\bgit\s+(-\S+\s+([^-\s]\S*\s+)?)*push\b.*(\s--force(?!-with-lease)\b|\s-f\b)/, 'Force push is not allowed.'],
	['ask', /\bgit\s+(-\S+\s+([^-\s]\S*\s+)?)*(push|merge)(?=\s|$)/, 'Pushing and merging need the owner to say yes.'],
	['ask', /\bgit\s+(-\S+\s+([^-\s]\S*\s+)?)*(reset\s+--hard|clean\s+-\w*f)/, 'This throws away uncommitted work.'],
	['deny', /\b(curl|wget)\b[^;&\n]*\|\s*(sudo\s+)?(ba|z)?sh\b/, 'Download the script, read it, then run it.'],
	['ask', /\b(psql|vercel)\b/, 'This reaches a live database or deployment.'],
	['ask', /\brm\s+-\w*[rR]\w*\s+(\S+\s+)*["']?(\.|\.\.|\/|~|\*|\.git|src|supabase|harness|\.claude)\/?["']?(\s|$)/, 'This deletes a whole project folder.'],
]

/** the text of a commit message is not a command; only forms where the shell expands nothing are cut */
const withoutMessages = (cmd) =>
	cmd
		.replace(/(\bgit commit\b[^\n]*<<\s*(['"])(\w+)\2[^\n]*\n)[\s\S]*?\n\3(?=\n|$)/g, '$1')
		.replace(/(\bgit commit\b[^\n;&|]*?\s-\w*m\s+)("[^"$`\\]*"|'[^']*')/g, '$1""')

/** a glob in a search also reaches ignored and hidden files; in matchesGlob `*` skips a leading dot */
const reaches = (glob, name) => matchesGlob(name, glob) || matchesGlob(name.slice(1), glob)

export function decide({ tool_name: tool, tool_input: input = {}, cwd }, { root, isTracked }) {
	if (tool === 'Bash') {
		const cmd = withoutMessages(String(input.command ?? ''))
		if (SECRET.test(cmd)) return ['deny', '.env files hold keys; use .env.example for the names.']
		for (const [verdict, pattern, why] of BASH) if (pattern.test(cmd)) return [verdict, why]
		if (/\b(rm|mv|sed\s+-i\S*|tee|truncate)\b[^|;&]*supabase\/migrations\//.test(cmd) || />\s*\S*supabase\/migrations\//.test(cmd))
			return ['ask', 'Change migrations with Edit/Write so the check on applied files works.']
		return null
	}
	if (tool.startsWith('mcp__')) {
		if (!DB_WRITE.test(tool)) return null
		if (JSON.stringify(input).includes(PROD_REF))
			return ['deny', 'Production Supabase is off limits: prepare the SQL and let the owner run it.']
		return ['ask', 'This changes a live Supabase project (dev). The owner confirms each write.']
	}
	if (tool === 'Grep' || tool === 'Glob') {
		const from = relative(root, resolve(cwd ?? root, input.path ?? '.'))
		const glob = (tool === 'Grep' ? input.glob : input.pattern)?.replace(`${root}/`, '')
		if (glob && (from === '' || from.startsWith('..')) && SECRET_FILES.some((f) => reaches(glob, f)))
			return ['deny', 'This pattern also matches .env files, which hold keys. Name the file type, for example *.ts.']
	}
	const path = input.file_path ?? input.notebook_path ?? input.path
	if (!path) return null
	const rel = relative(root, isAbsolute(path) ? path : resolve(cwd ?? root, path))
	const name = rel.split('/').pop()
	if (/^\.env(\..+)?$/.test(name) && name !== '.env.example')
		return ['deny', '.env files hold keys; use .env.example for the names.']
	if (['Read', 'Grep', 'Glob'].includes(tool)) return null
	if (MIGRATION.test(rel) && isTracked(rel))
		return ['deny', `${rel} is already applied. Add a new migration with a later timestamp instead.`]
	if (rel === 'package-lock.json') return ['deny', 'Run npm install instead of editing the lockfile.']
	if (RULES.test(rel)) return ['ask', `${rel} is part of the checks the agent is judged by.`]
	return null
}

if (import.meta.filename === process.argv[1]) {
	const event = JSON.parse(readFileSync(0, 'utf8'))
	const root = process.env.CLAUDE_PROJECT_DIR ?? event.cwd
	const isTracked = (rel) => {
		try {
			execFileSync('git', ['ls-files', '--error-unmatch', rel], { cwd: root, stdio: 'ignore' })
			return true
		} catch {
			return false
		}
	}
	const verdict = decide(event, { root, isTracked })
	if (verdict) {
		const [permissionDecision, permissionDecisionReason] = verdict
		console.log(
			JSON.stringify({
				hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason },
			}),
		)
	}
}
