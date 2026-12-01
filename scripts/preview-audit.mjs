import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { FIRST_GREEK_SEVEN as bank } from '../src/content/first-greek-seven.mjs';
const mobile = process.argv.includes('mobile');
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {channel:'chrome'});
try {
  const page = await browser.newPage({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile});
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('response', r=>{if (r.status()>=500) errors.push(r.status());});
  await page.addInitScript(() => localStorage.setItem('abyssos:settings', JSON.stringify({clearRejected:true})));
  await page.goto('http://127.0.0.1:3051/?test');
  await page.locator('#day-number').filter({hasText:/\d/}).waitFor();
  const today = await (await page.request.get('http://127.0.0.1:3051/api/today')).json();
  assert.equal(today.available,false);
  await page.locator('#intro [data-action="preview"]').click();
  for (const [i,p] of bank.entries()) {
    await page.waitForFunction(()=>document.body.dataset.phase==='answering');
    assert.equal(await page.locator('#prompt-text').textContent(),p.locales.el.text);
    if(i===0) {
      await page.reload();
      await page.waitForFunction(()=>document.body.dataset.phase==='answering');
      assert.equal(await page.locator('#prompt-text').textContent(),p.locales.el.text);
    }
    if (i === 6) {
      await page.locator('#answer').fill('εφυρος');
      await page.locator('#submit-btn').click();
      await page.locator('#answer-status').filter({hasText:'πιο συγκεκριμένα'}).waitFor();
      assert.equal(await page.locator('#answer').inputValue(), 'εφυρος');
      const pending = await page.evaluate(() => JSON.parse(window.render_game_to_text()));
      assert.equal(pending.round, 6);
      assert.equal(pending.results.length, 6);
      assert.equal(pending.score, 60);
    }
    const a=p.answers[0].locales.el;
    await page.locator('#answer').fill(i===0?'ντομαατ':a.name);
    await page.locator('#submit-btn').click();
    if (i === 0) {
      await page.waitForFunction(() => document.body.dataset.phase === 'landed');
      assert.match(await page.locator('#land-quip').innerText(), /ντομαατ.*Ντομάτα/);
      await page.reload();
      await page.waitForFunction(() => document.body.dataset.phase === 'landed');
      assert.match(await page.locator('#land-quip').innerText(), /ντομαατ.*Ντομάτα/);
    }
    await page.locator('#next-btn').click();
  }
  await page.waitForFunction(()=>document.body.dataset.phase==='done');
  const state=await page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  assert.equal(state.score,70);
  assert.equal(state.mode,'practice');
  assert.match(await page.locator('[data-review="0"]').innerText(), /ντομαατ.*Ντομάτα/);
  for(const [i,p] of bank.entries()){
    await page.locator('[data-review="'+i+'"]').click();
    const box=page.locator('.review-expanded').nth(i);
    await box.locator('.you').waitFor();
    assert.equal(await box.locator('li').count(),p.expectedAnswers);
    assert.deepEqual(await box.locator('a').evaluateAll(as=>as.map(a=>a.href)),p.sources);
  }
  await page.reload();
  await page.waitForFunction(()=>document.body.dataset.phase==='done');
  await page.locator('#results [data-action="preview"]').click();
  await page.waitForFunction(()=>document.body.dataset.phase==='answering');
  assert.equal(await page.locator('#prompt-text').textContent(),bank[0].locales.el.text);
  await page.locator('#answer').fill('ντοματ');
  await page.locator('#submit-btn').click();
  await page.waitForFunction(() => document.body.dataset.phase === 'landed');
  assert.match(await page.locator('#land-quip').innerText(), /ντοματ.*Ντομάτα/);
  await page.locator('#menu-btn').click();
  await page.locator('#menu-dialog [data-action="practice"]').click();
  await page.locator('#prompt-text').filter({hasText:'Κυκλάδων'}).waitFor();
  await page.waitForFunction(()=>document.body.dataset.phase==='answering');
  assert.match(await page.locator('#prompt-text').textContent(),/Κυκλάδων/);
  await page.locator('#answer').fill('Μύκονος');
  await page.locator('#submit-btn').click();
  await page.waitForFunction(()=>document.body.dataset.phase==='landed');
  assert.equal(await page.locator('#land-answer').textContent(),'“Μύκονος”');
  assert.deepEqual(errors,[]);
  console.log(mobile?'mobile':'desktop','7/7, 70 points, typos auto-scored, ambiguity clarified, raw input persisted, pilot and review passed');
} finally {await browser.close();}
