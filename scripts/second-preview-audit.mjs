import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { SECOND_GREEK_SEVEN as bank } from '../src/content/second-greek-seven.mjs';
const mobile=process.argv.includes('mobile');
const size=mobile?'mobile':'desktop';
const base='http://127.0.0.1:3051';
const browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'});
try {
  await mkdir('output/second-preview',{recursive:true});
  const page=await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=500)errors.push(`${r.status()} ${r.url()}`);});
  const phase=async value=>page.waitForFunction(value=>document.body.dataset.phase===value,value);
  await page.goto(base+'/?test');
  await page.locator('#day-number').filter({hasText:/\d/}).waitFor();
  const today=await (await page.request.get(base+'/api/today')).json();
  assert.equal(today.available,false);
  await page.screenshot({path:`output/second-preview/${size}-intro.png`});
  await page.locator('#intro [data-action="preview-second"]').click();
  await phase('answering');
  const run=await page.evaluate(()=>JSON.parse(localStorage.getItem('abyssos:run')));
  assert.equal((await page.request.get(base+'/api/review?run='+run.runId)).status(),403);
  for(const [i,p] of bank.entries()) {
    await phase(p.editorialBlock?'editorial':'answering');
    assert.equal(await page.locator('#prompt-text').textContent(),p.locales.el.text);
    assert.equal(await page.locator('#prompt-rule').textContent(),p.locales.el.rule);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(i===2||i===5)await page.screenshot({path:`output/second-preview/${size}-round-${i+1}.png`});
    if(p.editorialBlock) {
      assert.equal(await page.locator('#answer-dock').isVisible(),false);
      const button=await page.locator('#skip-editorial').boundingBox();
      const card=await page.locator('#prompt-card').boundingBox();
      assert.ok(button.y>=card.y && button.y+button.height<=card.y+card.height,'skip button visible without scrolling');
      assert.match(await page.locator('#editorial-status').textContent(),/χωρίς βαθμολόγηση/);
      if(i===5) {
        // A blocked round survives reload without becoming a timed answer field.
        await page.reload();await phase('editorial');
        assert.equal(await page.locator('#prompt-text').textContent(),p.locales.el.text);
      }
      await page.locator('#skip-editorial').click();
      await phase('landed');
      assert.equal(await page.locator('#land-points').textContent(),'Χωρίς βαθμολόγηση');
      assert.doesNotMatch(await page.locator('#land-quip').textContent(),/Ο χρόνος τελείωσε/);
    } else {
      if(i===0) {
        await page.locator('#answer').fill('καυτερό');await page.locator('#submit-btn').click();
        await page.locator('#answer-status').filter({hasText:'δεν βρέθηκε'}).waitFor();
      }
      await page.locator('#answer').fill(i===2 ? (mobile?'Ίος':'Σίφνος') : p.answers[0].locales.el.name);
      await page.locator('#submit-btn').click();await phase('landed');
    }
    await page.locator('#next-btn').click();
  }
  await phase('done');
  assert.match(await page.locator('.result-header').textContent(),/Δεύτερη.*χωρίς ημερομηνία.*υπό έλεγχο/);
  assert.match(await page.locator('.result-score').textContent(),/70 \/ 700/);
  assert.equal(await page.locator('#copy-result').count(),1);
  for(const [i,p] of bank.entries()) {
    await page.locator(`[data-review="${i}"]`).click();
    const box=page.locator('.review-expanded').nth(i);
    await box.locator('a').first().waitFor();
    assert.equal(await box.locator('li').count(),p.expectedAnswers);
    assert.deepEqual(await box.locator('a').evaluateAll(as=>as.map(a=>a.href)),p.sources);
    if(p.editorialBlock)assert.match(await box.locator('.editorial-note').textContent(),/Δεν υπάρχει ακόμη εγκεκριμένη/);
    else {
      const displayed=await box.locator('li>span:first-child').evaluateAll(spans=>spans.map(s=>s.firstChild.textContent));
      assert.deepEqual(displayed.sort(),p.answers.map(a=>a.locales.el.name).sort());
    }
  }
  await page.screenshot({path:`output/second-preview/${size}-review.png`});
  await page.reload();await phase('done');
  assert.equal(await page.locator('body').getAttribute('data-editorial-preview'),'false');
  const state=await (await page.request.get(base+'/api/state?run='+run.runId)).json();
  assert.equal(state.results.length,7);assert.equal(state.results.filter(r=>r.unscored).length,0);
  assert.equal(state.score,70);
  const history=await page.evaluate(()=>JSON.parse(localStorage.getItem('abyssos:history:v2')));
  assert.equal(Object.values(history).filter(r=>r.mode==='daily').length,0);
  assert.deepEqual(await (await page.request.get(base+'/api/today')).json(),today);
  await page.locator('#results [data-action="preview"]').click();await phase('answering');
  assert.match(await page.locator('#prompt-text').textContent(),/χωριάτικης/);
  assert.equal(await page.locator('body').getAttribute('data-editorial-preview'),'false');
  assert.equal(await page.locator('#editorial-controls').isVisible(),false);
  await page.locator('#menu-btn').click();await page.locator('#menu-dialog [data-action="practice"]').click();
  await page.locator('#prompt-text').filter({hasText:'Κυκλάδων'}).waitFor();await phase('answering');
  await page.locator('#answer').fill('Μύκονος');await page.locator('#submit-btn').click();await phase('landed');
  assert.match(await page.locator('#land-answer').textContent(),/Μύκονος/);
  assert.deepEqual(errors,[]);
  console.log(`${size}: 7 scored rounds, 70 points; all 54 answers and sources in review; reload, first preview, pilot, daily isolation passed; no browser/HTTP 5xx errors.`);
} finally {await browser.close();}
