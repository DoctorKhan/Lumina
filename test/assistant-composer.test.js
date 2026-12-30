import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectedImages, storedAssistant, agentName, controlPaste, clipboardImage } from '../src/assistantComposer.ts';

test('OpenAI Codex is selectable without changing the default or existing preferences', () => {
    for (const value of ['codex','claude','agent','hermes']) assert.equal(storedAssistant(value), value);
    assert.equal(storedAssistant(null), 'hermes');
    assert.equal(agentName('codex'), 'OpenAI Codex');
});

test('attach only remaining pasted screenshots in message order', () => {
    const cache = new Map([[1,'a'],[2,'b'],[3,'c']]);
    assert.deepEqual(selectedImages('[Image #3] then [Image #1] and [Image #3]',cache), ['c','a']);
    assert.deepEqual(selectedImages('[Image #4] [Image #1: /some/file]',cache), []);
});

test('Control-V invokes paste once and leaves Command-V alone', () => {
    assert.equal(controlPaste({ctrlKey:true,key:'v'}),true);
    assert.equal(controlPaste({ctrlKey:false,metaKey:true,key:'v'}),false);
    assert.equal(controlPaste({ctrlKey:true,shiftKey:true,key:'V'}),false);
    assert.equal(controlPaste({ctrlKey:true,key:'c'}),false);
});

test('supported screenshot bytes are preserved', async () => {
    const file = new File([new Uint8Array([137,80,78,71])], 'screen.png', {type:'image/png'});
    assert.equal(await clipboardImage(file),file);
});
