#!/usr/bin/env node
/** Stands in for the CLI: answers from the JSON list in FAKE_CLAUDE_PLAN, one entry per call. */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'

if (process.argv.includes('--help')) {
	console.log('--plugin-dir <path>')
	process.exit()
}
if (process.argv.includes('--version')) {
	console.log('test CLI')
	process.exit()
}
const dir = process.env.FAKE_CLAUDE_PLAN
const plan = JSON.parse(readFileSync(`${dir}/plan.json`, 'utf8'))
const step = plan.shift()
writeFileSync(`${dir}/plan.json`, JSON.stringify(plan))
appendFileSync(
	`${dir}/calls.jsonl`,
	`${JSON.stringify({ args: process.argv.slice(2), prompt: readFileSync(0, 'utf8'), env: Object.keys(process.env) })}\n`,
)
for (const [file, text] of Object.entries(step.write ?? {})) writeFileSync(file, text)
if (process.argv.includes('--output-format=stream-json')) {
	console.log(JSON.stringify({
		type: 'system', subtype: 'init', session_id: step.session ?? 's',
		plugins: process.argv.includes('--plugin-dir') && !step.unloaded ? [{ name: 'agent-harness' }] : [],
	}))
}
console.log(
	JSON.stringify({
		type: 'result',
		subtype: step.status ?? 'success',
		is_error: false,
		result: step.text ?? '',
		session_id: step.session ?? 's',
		total_cost_usd: step.cost ?? 0.1,
		structured_output: step.out,
	}),
)
