#!/usr/bin/env node
/** Stands in for the CLI: answers from the JSON list in FAKE_CLAUDE_PLAN, one entry per call. */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'

const dir = process.env.FAKE_CLAUDE_PLAN
const plan = JSON.parse(readFileSync(`${dir}/plan.json`, 'utf8'))
const step = plan.shift()
writeFileSync(`${dir}/plan.json`, JSON.stringify(plan))
appendFileSync(
	`${dir}/calls.jsonl`,
	`${JSON.stringify({ args: process.argv.slice(2), prompt: readFileSync(0, 'utf8'), env: Object.keys(process.env) })}\n`,
)
for (const [file, text] of Object.entries(step.write ?? {})) writeFileSync(file, text)
console.log(
	JSON.stringify({
		subtype: 'success',
		is_error: false,
		result: '',
		session_id: step.session ?? 's',
		total_cost_usd: step.cost ?? 0.1,
		structured_output: step.out,
	}),
)
