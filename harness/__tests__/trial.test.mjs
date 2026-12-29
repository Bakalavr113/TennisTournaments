import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { git } from '../lib.mjs'
import { attempt, commitStart, prepare, schedule, metadata } from '../exam/trial.mjs'

test('alternation reverses each repeated task', () => {
	assert.deepEqual(schedule([1, 2], 2, ['bare','plugin']).map(x => x.variant[0]), [...'bppbpbbp'])
})

test('historical workspace and session outcomes', async t => {
	const cwd = mkdtempSync(join(tmpdir(), 'trial-'))
	t.after(() => rmSync(cwd, { recursive: true, force: true }))
	process.env.HARNESS_CLAUDE_BIN = join(import.meta.dirname, 'fake-claude.mjs')
	process.env.FAKE_CLAUDE_PLAN = cwd
	const repo = join(import.meta.dirname, '../..')
	assert.equal(metadata(repo, repo, 'sonnet', true).claudeVersion, 'test CLI')
	writeFileSync(join(cwd,'package.json'), JSON.stringify({scripts:{ lint:'biome check .', test:'vitest run' }}))
	for (const variant of ['plugin','bare']) {
		mkdirSync(join(cwd,'.claude'))
		writeFileSync(join(cwd,'CLAUDE.md'), 'leak')
		prepare(cwd, variant)
		for (const path of ['CLAUDE.md','.claude']) assert(!existsSync(join(cwd,path)))
		const config = join(cwd,'harness.config.json')
		if (variant === 'bare') assert(!existsSync(config))
		else assert.deepEqual(JSON.parse(readFileSync(config)).checks.map(c=>c.cmd),
			[['node_modules/.bin/tsc','-b'],['npm','run','lint'],['npm','run','test']])
	}
	mkdirSync(join(cwd,'.harness'))
	const events = ['guard deny','guard ask','stop green','stop red','stop green','stop gave-up'].map(pair => {
		const [kind, verdict] = pair.split(' ')
		return JSON.stringify({kind, verdict, session:'s'})
	})
	writeFileSync(join(cwd,'plan.json'),JSON.stringify([
		{text:'INCOMPLETE'}, {text:'DONE',write:{'.harness/events.jsonl':events.join('\n')}},
		{unloaded:true}, {status:'error_max_budget_usd'}, {status:'error'}, {},
	]))
	const run = (variant='plugin',timeoutMs) => attempt({cwd, model:'sonnet',prompt:'ticket',timeoutMs},
		variant, '/local/plugin', async () => ({pass:false,tests:false}), () => variant === 'bare')
	const bare = await run('bare')
	assert.equal(bare.falseDone,false)
	assert(bare.slept)
	const row = await run()
	assert.equal(row.blocks,1)
	assert.equal(row.denials,1)
	assert(row.falseDone && row.recovered)
	for (const status of ['plugin-load','budget','cli','timeout']) {
		const result = await run('plugin', status === 'timeout' ? 1 : undefined)
		assert.equal(result.status,status)
		assert.equal(result.pass,null)
	}
	const [a,b] = readFileSync(join(cwd,'calls.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line))
	assert.equal(a.prompt,b.prompt)
	assert.deepEqual(b.args,[...a.args,'--plugin-dir','/local/plugin'])
})

test('the starting commit contains the plugin checks even when ignored locally', t => {
	for (const variant of ['bare', 'plugin']) {
		const cwd = mkdtempSync(join(tmpdir(), 'trial-base-'))
		t.after(() => rmSync(cwd, {recursive:true, force:true}))
		writeFileSync(join(cwd, '.gitignore'), 'harness.config.json\n')
		writeFileSync(join(cwd, 'package.json'), JSON.stringify({scripts:{typecheck:'tsc', 'test:ci':'vitest run'}}))
		prepare(cwd, variant)
		commitStart(cwd, variant)
		assert.equal(git(cwd,'status','--porcelain'), '')
		assert.equal(git(cwd,'rev-list','--count','HEAD').trim(), '1')
		const files = git(cwd,'ls-tree','--name-only','HEAD')
		assert.equal(files.includes('harness.config.json'), variant === 'plugin')
		if (variant === 'plugin') {
			const config = JSON.parse(git(cwd, 'show', 'HEAD:harness.config.json'))
			assert.deepEqual(config.checks.map(c=>c.cmd), [
				['npm','run','typecheck'], ['node_modules/.bin/biome','check','.'], ['npm','run','test:ci'],
			])
		}
	}
})
