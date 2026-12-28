import test from "node:test"
import assert from "node:assert/strict"
import { calibrate } from "../scripts/check-vetting"
import { scoreCard, candidateInput } from "../src/features/vetting/validation"

test("pilot benchmarks and paired reviewer comparison are descriptive", () => {
  const scores = [9,10,11].map(n=>scoreCard([4,4,n-8].map(points=>({points,evidence:"sample"}))))
  assert.deepEqual(scores.map(s=>s.score),[75,83,92])
  assert.deepEqual(scores.map(s=>[s.meets80,s.meets85]),[[false,false],[true,false],[true,true]])
  const sample = {roleVersion:"demo-v1", cases:[
    {first:[4,4,2],second:[4,4,3],panelAdvance:true},
    {first:[4,4,2],second:[4,4,1],panelAdvance:false},
  ]}
  const result = calibrate(sample)
  assert.equal(result.roleVersion, "demo-v1")
  assert.equal(result.panelAdvances, 1)
  assert.deepEqual(result.thresholds.map(t=>[t.secondBelowDespitePanelAdvance,t.secondAboveOrEqualDespitePanelHold]),[[0,0],[0,0]])
  assert.deepEqual(result.meanAbsolutePointGap,[0,0,1])
  assert.deepEqual(result.thresholds.map(t=>[t.reviewerDisagreements,t.firstBelowDespitePanelAdvance,t.firstAboveOrEqualDespitePanelHold]),[[1,0,1],[1,1,0]])
  assert.throws(()=>calibrate({...sample,cases:[]}))
  assert.throws(()=>calibrate({...sample,email:"candidate@example.test"}))
})

test("interview routes require explicit consent and reject injected identity",()=>{
  const jobId = "987ba1fb-259d-4a33-88ac-ce500c86b09a"
  for (const action of ["start","human","reassess"]) {
    const data = {jobId,action,...(action==="reassess"?{attemptId:jobId}:{})}
    assert.equal(candidateInput.safeParse(data).success,false)
    assert.equal(candidateInput.safeParse({...data,consent:true}).success,true)
    assert.equal(candidateInput.safeParse({...data,consent:true,userId:"other"}).success,false)
  }
})
