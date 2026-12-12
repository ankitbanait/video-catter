// Checks for the local voiceover engine (src/engines/tts.cjs): voice list parsing and argument checks.
// Usage: node tools/tts_test.cjs   (exit code 0 when all pass; speaks nothing)
const assert = require('node:assert'), { parseSay, parseWin, createTts } = require('../src/engines/tts.cjs');
const say = ['Albert              en_US    # Hello! My name is Albert.', 'Samantha            en_US    # Hello! My name is Samantha.',
  'Eddy (English (UK)) en_GB    # Hello! My name is Eddy.', 'Bells               en_US    # Hello! My name is Bells.', 'Tingting            zh_CN    # hi', 'Tingting            zh_CN    # again', 'not a voice line'].join('\n');
assert.deepStrictEqual(parseSay(say), [{ name: 'Samantha', lang: 'en-US', sample: 'Hello! My name is Samantha.' }, { name: 'Eddy (English (UK))', lang: 'en-GB', sample: 'Hello! My name is Eddy.' }, { name: 'Tingting', lang: 'zh-CN', sample: 'hi' }]);
assert.deepStrictEqual(parseWin('Microsoft David Desktop|en-US\r\nMicrosoft Zira Desktop|en-US\r\n\r\nbad'), [{ name: 'Microsoft David Desktop', lang: 'en-US' }, { name: 'Microsoft Zira Desktop', lang: 'en-US' }]);
(async () => {
  const t = createTts('/nonexistent', 'ffmpeg', 'linux');
  await assert.rejects(t.speak({ text: 'hi', voice: 'x', rate: 180 }), /macOS and Windows/);
  if (process.platform === 'darwin') {
    const m = createTts('/nonexistent', 'ffmpeg');
    await assert.rejects(m.speak({ text: '', voice: 'Samantha', rate: 180 }), /Type what/);
    await assert.rejects(m.speak({ text: 5, voice: 'Samantha', rate: 180 }), /Type what/);
    await assert.rejects(m.speak({ text: 'x'.repeat(5001), voice: 'Samantha', rate: 180 }), /under 5000/);
    await assert.rejects(m.speak({ text: 'hi', voice: '-o /tmp/x', rate: 180 }), /Choose a voice/);
    await assert.rejects(m.speak({ text: 'hi', voice: (await m.voices())[0].name, rate: 5000 }), /Speed/);
    await assert.rejects(m.sample('-o /tmp/x'), /Choose a voice/);
    await assert.rejects(m.sample(7), /Choose a voice/);
  }
  console.log('tts: all passed');
})().catch(e => { console.error(e); process.exit(1); });
// 0.15.5 (W5): the newer Windows voices are listed after the older ones, without duplicates, each with its engine.
{
  const T = require('../src/engines/tts.cjs'), assert = require('assert');
  const m = T.mergeWin(T.parseWin('Microsoft Zira Desktop|en-US'), T.parseWin('Microsoft Zira|en-US\r\nMicrosoft Kalpana|hi-IN'));
  assert.deepStrictEqual(m.map(v => v.name + ':' + v.engine), ['Microsoft Zira Desktop:sapi', 'Microsoft Kalpana:onecore']);
  assert.strictEqual(T.oneCoreSpeed(180), '1.00'); assert.strictEqual(T.oneCoreSpeed(1000), '3.00');
  console.log('tts W5: passed');
}
