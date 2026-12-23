import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
import en from '../examples/locales/en.json' with {type:'json'}
import zh from '../examples/locales/zh-Hans.json' with {type:'json'}

test('The UI example is separate from the Skill and has English and Chinese messages',()=>{
  assert.deepEqual(Object.keys(en).sort(),Object.keys(zh).sort())
  for(const key of ['view.overview.title','widget.summary.title']) assert.ok(en[key] && zh[key])
})
test('Generate both UI kinds and verify the archive',{skip:!process.env.AIDES_COMPONENT_CLI},t=>{
  const tmp=mkdtempSync(join(tmpdir(),'component-template-'))
  t.after(()=>rmSync(tmp,{recursive:true,force:true}))
  const path=join(tmp,'component')
  cpSync(new URL('../component/',import.meta.url),path,{recursive:true})
  function run(...args) {
    return JSON.parse(execFileSync(process.execPath,[process.env.AIDES_COMPONENT_CLI,...args,'--json'],{encoding:'utf8'}))
  }
  assert.equal(run('locales',path).locales,null)
  run('add',path,'view','overview')
  run('add',path,'widget','summary')
  assert.deepEqual(JSON.parse(readFileSync(join(path,'locales/en.json'))),en)
  cpSync(new URL('../examples/locales/zh-Hans.json',import.meta.url),join(path,'locales/zh-Hans.json'))
  assert.deepEqual(run('locales',path).locales.coverage['zh-Hans'].missing,[])
  const result=run('package',path,tmp)
  const archive=join(tmp,result.filename)
  assert.equal(run('verify',archive,archive+'.sha256').sha256,result.sha256)
})
