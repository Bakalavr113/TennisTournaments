#!/usr/bin/env node
/**
 * Stop: once the context is large, asks for a fresh HANDOFF.md, so that automatic compaction finds
 * one. (The session-handoff plugin refuses to compact without a handoff younger than
 * HANDOFF_STALE_SECONDS, and an agent cannot run /compact itself.)
 */
import { closeSync, fstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs'
import { join } from 'node:path'

const LIMIT = Number(process.env.HANDOFF_AT_TOKENS ?? 150_000)
/** renewed at half the age the plugin accepts, so it is still fresh when compaction comes */
const MAX_AGE_MS = (Number(process.env.HANDOFF_STALE_SECONDS ?? 600) * 1000) / 2
const TAIL = 4 * 1024 * 1024

/** what the last answer of the main conversation had in context, from the end of the transcript */
export function contextTokens(lines) {
	for (const line of lines.toReversed()) {
		if (line.includes('"compact_boundary"')) return 0
		if (!line.includes('"usage"')) continue
		try {
			const entry = JSON.parse(line)
			const u = entry.message?.usage
			if (entry.type !== 'assistant' || entry.isSidechain || !u) continue
			return (
				(u.input_tokens ?? 0) +
				(u.cache_read_input_tokens ?? 0) +
				(u.cache_creation_input_tokens ?? 0) +
				(u.output_tokens ?? 0)
			)
		} catch {
			// the first line of the tail may be cut in half
		}
	}
	return 0
}

function tail(path) {
	const fd = openSync(path, 'r')
	try {
		const { size } = fstatSync(fd)
		const length = Math.min(size, TAIL)
		const buffer = Buffer.alloc(length)
		readSync(fd, buffer, 0, length, size - length)
		return buffer.toString('utf8').split('\n')
	} finally {
		closeSync(fd)
	}
}

if (import.meta.filename === process.argv[1]) {
	const event = JSON.parse(readFileSync(0, 'utf8'))
	// an exam or orchestrator run is short and has nobody to hand over to
	if (process.env.HARNESS_RUN || event.stop_hook_active) process.exit(0)
	const root = process.env.CLAUDE_PROJECT_DIR ?? event.cwd
	const tokens = contextTokens(tail(event.transcript_path))
	if (tokens < LIMIT) process.exit(0)
	const newest = Math.max(
		0,
		...readdirSync(root)
			.filter((f) => /^HANDOFF(\..+)?\.md$/.test(f))
			.map((f) => statSync(join(root, f)).mtimeMs),
	)
	if (Date.now() - newest < MAX_AGE_MS) process.exit(0)
	console.log(
		JSON.stringify({
			decision: 'block',
			reason: `The context holds ${Math.round(tokens / 1000)}k tokens and will be compacted soon. Run the session-handoff:handoff skill now (without it, update HANDOFF.md in the project root: goal, state, decisions and why, next step). Then finish; do not repeat your last answer.`,
		}),
	)
}
