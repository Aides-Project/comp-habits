import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import manifest from '../component/component.json' with {type:'json'}
import sample from './fixtures/edit.json' with {type:'json'}

test('The writing entry includes missing-input handling and a preservation rule', () => {
  const entry = manifest.skills.find(s => s.id === 'example')
  const body = readFileSync(new URL('../component/'+entry.entry,import.meta.url),'utf8')
  assert.match(body,/missing, ask/)
  assert.match(body,/names and numbers intact/)
  for (const fact of sample.keep) {
    assert.ok(sample.input.includes(fact))
    assert.ok(sample.example.includes(fact))
  }
})

test('The starter still builds the original permission-free Skill archive', {
  skip: !process.env.AIDES_COMPONENT_CLI
}, () => {
  const run = command => JSON.parse(execFileSync(process.execPath,
    [process.env.AIDES_COMPONENT_CLI, command, 'component', '--json'],
    {cwd: new URL('../', import.meta.url), encoding: 'utf8'}))
  const info = run('inspect')
  assert.equal(info.manifest.minAidesVersion, '0.5.0')
  assert.deepEqual(info.capabilities, [])
  assert.equal(info.hostOperations, undefined)
  assert.equal(run('test').sha256, '11594ba753939733ad18886b40aa659e8b2a3d0ecfd8468c1dc9aba357aa1f73')
})
