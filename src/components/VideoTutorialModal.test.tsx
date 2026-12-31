import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { VideoTutorialModal } from './VideoTutorialModal';
import { existsSync, readFileSync } from 'node:fs';
test('former private recording is not served; guided tutorial remains available',()=>{
 const html=renderToStaticMarkup(React.createElement(VideoTutorialModal,{onClose:()=>{},onOpenGuide:()=>{}}));
 assert.match(html,/Abrir tutorial guiado/);
 assert.doesNotMatch(html,/<video|\.mp4/);
 assert.equal(existsSync('public/tutorial_completo.mp4'),false);
 assert.equal(existsSync('public/tutorial_cs.mp4'),false);
 assert.doesNotMatch(readFileSync('src/components/admin/PublisherFormLinkManager.tsx','utf8'),/\/tutorial_cs\.mp4/);
});
