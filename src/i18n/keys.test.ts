import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import uk from './uk.json'

/**
 * A missing translation shows the user the key itself — «pwa.updateTitle» in the middle of the
 * screen. It slips through review easily, so the keys the code asks for are checked against the
 * file. Keys built at runtime (`t(\`bracket.${key}\`)`) are out of reach here and stay on review.
 */
const CALL = /(?<![A-Za-z0-9_$.])t\(\s*'([a-zA-Z][\w.]*)'/g

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name)
		if (statSync(path).isDirectory()) return sourceFiles(path)
		if (!/\.tsx?$/.test(name) || name.includes('.test.')) return []
		return [path]
	})
}

const has = (key: string) =>
	key.split('.').reduce<unknown>((node, part) => {
		if (typeof node !== 'object' || node === null) return undefined
		return (node as Record<string, unknown>)[part]
	}, uk) !== undefined

describe('translations', () => {
	it('has every key the code asks for by name', () => {
		const missing: string[] = []
		for (const file of sourceFiles('src')) {
			const source = readFileSync(file, 'utf8')
			for (const [, key] of source.matchAll(CALL)) {
				if (!has(key)) missing.push(`${key} — ${file}`)
			}
		}
		expect(missing).toEqual([])
	})

	it('finds the keys of the update banner, which once showed raw', () => {
		for (const key of ['pwa.updateTitle', 'pwa.updateHint', 'pwa.later', 'pwa.update']) {
			expect(has(key), key).toBe(true)
		}
	})
})
