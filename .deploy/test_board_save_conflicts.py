import pathlib, subprocess, unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class BoardSaveConflictTests(unittest.TestCase):
    def test_rebase_and_retry_preserve_other_articles(self):
        script=r"""
import fs from 'node:fs';import assert from 'node:assert/strict';
const {rebaseBoard,saveBoardWithRebase}=await import('data:text/javascript;base64,'+fs.readFileSync('board-save.js').toString('base64'));
const row=(id,instruction,extra={})=>({id,kind:'note',instruction,...extra});
const base={date:'2026-12-24',boardId:'all',canEdit:true,rows:[row('a','first'),row('b','second')],settings:{title:'掲示板',background:'blue'},version:'v1'};
const latest={...base,version:'v2',rows:[row('a','other edit',{highlight:true}),row('q','other add'),row('b','second',{visible:false})],settings:{title:'掲示板',background:'green'}};
const payload={rows:[...base.rows,row('n','new')],version:base.version,requestId:'stable',settings:base.settings};
const result=rebaseBoard(base,payload,latest,'daily');
assert.deepEqual(result.conflicts,[]);
assert.deepEqual(result.next.rows.map(x=>x.id),['a','q','b','n']);
assert.equal(result.next.rows[0].instruction,'other edit');assert.equal(result.next.rows[2].visible,false);
assert.equal(result.next.settings.background,'green');
const reorder=rebaseBoard(base,{...payload,rows:[base.rows[1],base.rows[0]]},latest,'daily');
assert.deepEqual(reorder.next.rows.map(x=>x.id),['b','q','a']);
const edit=rebaseBoard(base,{...payload,rows:[row('a','my edit'),base.rows[1]]},latest,'daily');
assert.equal(edit.conflicts.length,1);assert.equal(edit.next.rows[0].highlight,true);
const deleteEdited=rebaseBoard(base,{...payload,rows:[base.rows[1]]},latest,'daily');
assert.equal(deleteEdited.conflicts.length,1);assert.equal(deleteEdited.next.rows.some(r=>r.id==='q'),true);
let calls=0;const saved=await saveBoardWithRebase(base,payload,async p=>{calls++;if(calls===1)throw Object.assign(Error('conflict'),{status:409});if(calls===2)throw Object.assign(Error('network'),{unconfirmedWrite:true});assert.equal(p.requestId,'stable');assert.equal(p.version,'v2');return p;},async()=>latest,'daily',()=>{throw Error('unexpected confirmation')});
assert.equal(calls,3);assert.equal(saved.rows.length,4);
await assert.rejects(saveBoardWithRebase(base,{...payload,rows:[row('a','mine'),base.rows[1]]},async()=>{throw Object.assign(Error('conflict'),{status:409});},async()=>latest,'daily',()=>false),/保存を中止/);
const slide=(id,body,image=null)=>({id,kind:'notice',title:'案内',body,visible:true,seconds:10,image});
const g={date:base.date,board:'all',canEdit:true,version:'g1',mainSeconds:20,slides:[slide('x','old',{id:'image1'})]};
const nextG={...g,version:'g2',mainSeconds:25,slides:[slide('x','other',{id:'image2'}),slide('q','other added')]};
const merged=rebaseBoard(g,{version:'g1',slides:[...g.slides,slide('n','new')],mainSeconds:20,saveDefaults:true},nextG,'guide');
assert.deepEqual(merged.conflicts,[]);assert.equal(merged.next.slides[0].image.id,'image2');assert.equal(merged.next.mainSeconds,25);assert.equal(merged.next.saveDefaults,false);
"""
        subprocess.run(['node','--input-type=module','-e',script],cwd=ROOT,check=True)
if __name__=='__main__':unittest.main()
