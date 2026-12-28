import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WeekendProgramRecord } from '../../../core/schedules/types';
import { formatWeekendProgramSubtitle } from './weekendProgramPresentation';

const row: WeekendProgramRecord = {
  id: 'fake', meetingDate: '2027-01-03', chairmanPublisherId: 'p1',
  chairmanName: 'Presidente Teste', watchtowerConductorPublisherId: 'p2',
  watchtowerConductorName: 'Dirigente Teste', watchtowerReaderPublisherId: 'p3',
  watchtowerReaderName: 'Leitor Teste', speakerId: 'p4', speakerName: 'Orador Teste',
  speakerCongregationName: null, outlineNumber: null, talkTitle: null,
  hospitalityGroupName: null, isCircuitOverseerVisit: false, status: 'scheduled', notes: null,
};

test('UI3: shows distinct conductor and reader in weekend list', () => {
  const text = formatWeekendProgramSubtitle(row);
  assert.match(text, /Dirigente de A Sentinela: Dirigente Teste/);
  assert.match(text, /Leitor de A Sentinela: Leitor Teste/);
  assert.match(text, /Pres\.: Presidente Teste/);
  assert.match(text, /Orador: Orador Teste/);
});

test('UI3: no invented conductor for null or assembly record', () => {
  assert.doesNotMatch(formatWeekendProgramSubtitle({ ...row, watchtowerConductorPublisherId: null, watchtowerConductorName: null }), /Dirigente de A Sentinela/);
  assert.doesNotMatch(formatWeekendProgramSubtitle({ ...row, isAssemblyOrConvention: true }), /Dirigente de A Sentinela/);
  assert.equal(formatWeekendProgramSubtitle({ ...row, chairmanName: null, watchtowerConductorName: null, watchtowerReaderName: null, speakerName: null }), 'Programação em preparação');
});
