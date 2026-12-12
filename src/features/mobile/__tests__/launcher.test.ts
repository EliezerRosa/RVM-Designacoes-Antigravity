import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import { ATOMIC_ACTIONS, type ActionActorContext } from '../../../core/actions';
import {
  applyLauncherDrop,
  createDefaultRvmLauncherConfig,
  parseLauncherConfig,
  reconcileLauncherWithCapabilities,
  type LauncherConfig,
  type LauncherFolderItem,
} from '../launcher';

function makeActor(overrides: Partial<ActionActorContext> = {}): ActionActorContext {
  return {
    isAdmin: false,
    actorPublisherId: 'pub-50',
    actorCongregationId: 'cong-1',
    actorFieldGroupId: 'grp-1',
    capabilities: new Set<CanonicalCapabilityKey>(),
    ...overrides,
  };
}

describe('Onda 1 · Bloco 1C — UI 3 Launcher Android Dirigida por JSON', () => {
  it('valida manifesto JSON padrão RVM e rejeita JSON inválido com mensagem clara', () => {
    const def = createDefaultRvmLauncherConfig();
    const parsed = parseLauncherConfig(JSON.parse(JSON.stringify(def)));
    assert.equal(parsed.columns, 5);
    assert.equal(parsed.rows, 5);
    assert.ok(parsed.apps.length >= 15);
    assert.equal(parsed.events.length, 0); // zero dado pessoal hardcoded

    assert.throws(() => parseLauncherConfig({ columns: 99, apps: [], pages: [] }), /columns/);
    assert.throws(() => parseLauncherConfig({ columns: 5, rows: 5, apps: [], pages: [] }), /apps/);
  });

  it('dinâmica Android completa: soltar app sobre app cria pasta; arrastar para fora dissolve pasta <= 1 app', () => {
    const cfg: LauncherConfig = {
      schemaVersion: '1.0',
      columns: 5,
      rows: 5,
      locale: 'pt-BR',
      wallpaper: 'gradient:ocean',
      search: { enabled: true },
      apps: [
        { id: 'a1', name: 'Partes', actionId: 'self.queryMyAssignments', icon: { symbol: 'P', bg: '#2563eb' } },
        { id: 'a2', name: 'S-4', actionId: 'report.submitS4', icon: { symbol: 'S4', bg: '#7c3aed' } },
        { id: 'a3', name: 'Ausência', actionId: 'absence.upsert', icon: { symbol: 'A', bg: '#ea580c' } },
      ],
      pages: [
        {
          id: 'p1',
          items: [
            { type: 'app', id: 'i1', x: 0, y: 0, appId: 'a1' },
            { type: 'app', id: 'i2', x: 1, y: 0, appId: 'a2' },
            { type: 'app', id: 'i3', x: 2, y: 0, appId: 'a3' },
          ],
        },
      ],
      dock: [],
      events: [],
    };

    // 1. Soltar a1 sobre a2 -> cria pasta aberta com [a2, a1]
    const merged = applyLauncherDrop(
      cfg,
      { source: 'home', pageIndex: 0, itemId: 'i1', appId: 'a1', originX: 0, originY: 0 },
      { kind: 'merge', pageIndex: 0, itemId: 'i2' },
      null
    );
    assert.equal(merged.changed, true);
    assert.ok(merged.nextOpenFolderId);
    const createdFolder = merged.config.pages[0].items.find(
      (i): i is LauncherFolderItem => i.type === 'folder' && i.id === merged.nextOpenFolderId
    );
    assert.ok(createdFolder);
    assert.deepEqual(createdFolder.apps, ['a2', 'a1']);

    // 2. Arrastar a3 para dentro da pasta existente (folder-add)
    const added = applyLauncherDrop(
      merged.config,
      { source: 'home', pageIndex: 0, itemId: 'i3', appId: 'a3', originX: 2, originY: 0 },
      { kind: 'folder-add', pageIndex: 0, folderId: createdFolder.id },
      null
    );
    const folderWith3 = added.config.pages[0].items.find(
      (i): i is LauncherFolderItem => i.type === 'folder' && i.id === createdFolder.id
    )!;
    assert.deepEqual(folderWith3.apps, ['a2', 'a1', 'a3']);

    // 3. Reordenar dentro da pasta aberta (mover a3 do índice 2 para 0)
    const reordered = applyLauncherDrop(
      added.config,
      { source: 'folder', pageIndex: 0, folderId: createdFolder.id, appId: 'a3', folderIndex: 2 },
      { kind: 'open-folder', index: 0 },
      createdFolder.id
    );
    const folderReordered = reordered.config.pages[0].items.find(
      (i): i is LauncherFolderItem => i.type === 'folder' && i.id === createdFolder.id
    )!;
    assert.deepEqual(folderReordered.apps, ['a3', 'a2', 'a1']);

    // 4. Arrastar a3 para o Dock
    const toDock = applyLauncherDrop(
      reordered.config,
      { source: 'folder', pageIndex: 0, folderId: createdFolder.id, appId: 'a3', folderIndex: 0 },
      { kind: 'dock', index: 0 },
      createdFolder.id
    );
    assert.equal(toDock.config.dock.length, 1);
    assert.equal(toDock.config.dock[0].appId, 'a3');

    // 5. Arrastar a2 para fora da pasta (para célula livre 4,4) -> resta só a1 => dissolve pasta automaticamente!
    const dissolved = applyLauncherDrop(
      toDock.config,
      { source: 'folder', pageIndex: 0, folderId: createdFolder.id, appId: 'a2', folderIndex: 0 },
      { kind: 'cell', pageIndex: 0, x: 4, y: 4 },
      createdFolder.id
    );
    assert.equal(dissolved.nextOpenFolderId, null);
    assert.equal(
      dissolved.config.pages[0].items.some((i) => i.type === 'folder'),
      false,
      'Pasta com apenas 1 app deve se dissolver automaticamente'
    );
    assert.ok(dissolved.config.pages[0].items.some((i) => i.type === 'app' && i.appId === 'a1'));
    assert.ok(dissolved.config.pages[0].items.some((i) => i.type === 'app' && i.appId === 'a2' && i.x === 4 && i.y === 4));

    // 6. Criar nova página ao arrastar para borda direita (`new-page`)
    const movedItem = dissolved.config.pages[0].items.find((i) => i.type === 'app' && i.appId === 'a2')!;
    const newPage = applyLauncherDrop(
      dissolved.config,
      { source: 'home', pageIndex: 0, itemId: movedItem.id, appId: 'a2', originX: 4, originY: 4 },
      { kind: 'new-page' },
      null
    );
    assert.equal(newPage.config.pages.length, 2);
    assert.equal(newPage.nextPageIndex, 1);
  });

  it('Reconciliador DAV: bloqueia sem governance.ui.mobile e filtra apps/pastas por Nível 2 fail-closed', () => {
    const def = createDefaultRvmLauncherConfig();

    // Sem governance.ui.mobile -> bloqueado no Nível 1
    const noUiGate = reconcileLauncherWithCapabilities(
      def,
      makeActor({ capabilities: new Set<CanonicalCapabilityKey>(['attendance.enter', 'congregation.admin']) })
    );
    assert.equal(noUiGate.uiAllowed, false);
    assert.equal(noUiGate.config.apps.length, 0);

    // Publicador comum com governance.ui.mobile -> vê Minhas Partes, Ausências, S-4 e Meu .ics; NÃO vê Governança, Assistência S-88, Fechar S-1 nem Escalas A/V
    const regularPub = reconcileLauncherWithCapabilities(
      def,
      makeActor({ capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.mobile']) })
    );
    assert.equal(regularPub.uiAllowed, true);
    const pubAppIds = new Set(regularPub.config.apps.map((a) => a.id));
    assert.equal(pubAppIds.has('my-assignments'), true);
    assert.equal(pubAppIds.has('submit-s4'), true);
    assert.equal(pubAppIds.has('register-absence'), true);
    assert.equal(pubAppIds.has('calendar-ics'), true);
    assert.equal(pubAppIds.has('record-attendance'), false);
    assert.equal(pubAppIds.has('close-month'), false);
    assert.equal(pubAppIds.has('gov-set-ui'), false);
    assert.equal(pubAppIds.has('gov-json'), false);
    assert.equal(pubAppIds.has('support-av'), false);
    assert.equal(pubAppIds.has('weekend-manage'), false);
    assert.equal(pubAppIds.has('pw-shift'), false);
    // Pasta de Governança (vazia) foi eliminada do grid
    assert.equal(
      regularPub.config.pages[0].items.some((i) => i.id === 'f-gov'),
      false
    );

    // Novo privilégio concedido (attendance.enter + schedules.av.manage + schedules.view) é injetado automaticamente
    const withAttendanceAndAv = reconcileLauncherWithCapabilities(
      regularPub.config,
      makeActor({
        capabilities: new Set<CanonicalCapabilityKey>([
          'governance.ui.mobile',
          'attendance.enter',
          'schedules.av.manage',
          'schedules.view',
        ]),
      })
    );
    assert.equal(withAttendanceAndAv.uiAllowed, true);
    assert.ok(withAttendanceAndAv.addedAppIds.includes('record-attendance'));
    assert.ok(withAttendanceAndAv.addedAppIds.includes('s88-summary'));
    assert.ok(withAttendanceAndAv.addedAppIds.includes('support-av'));
    assert.ok(withAttendanceAndAv.addedAppIds.includes('support-list'));
    assert.ok(withAttendanceAndAv.addedAppIds.includes('weekend-list'));
    assert.equal(withAttendanceAndAv.addedAppIds.includes('weekend-manage'), false);
  });

  it('Onda F2: pacote móvel expõe >= 57 ações DAV válidas, libera cotidiano ao publicador e restringe Log 5W ao Admin', () => {
    const def = createDefaultRvmLauncherConfig();
    const validIds = new Set(ATOMIC_ACTIONS.map((a) => a.actionId));
    const davApps = def.apps.filter((a) => Boolean(a.actionId));
    const uniqueDavIds = new Set(davApps.map((a) => a.actionId!));

    for (const id of uniqueDavIds) {
      assert.ok(validIds.has(id), `actionId desconhecido no manifest UI 3: "${id}"`);
    }
    assert.ok(uniqueDavIds.size >= 57, `Esperava >= 57 ações DAV no pacote móvel, encontrou ${uniqueDavIds.size}`);

    // Publicador comum vê Anúncios, Confirmar Apoio e Disp. TP; NÃO vê Log 5 W's nem Novo Aviso
    const regularPub = reconcileLauncherWithCapabilities(
      def,
      makeActor({ capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.mobile']) })
    );
    const pubIds = new Set(regularPub.config.apps.map((a) => a.id));
    assert.equal(pubIds.has('announcement-list'), true);
    assert.equal(pubIds.has('support-confirm'), true);
    assert.equal(pubIds.has('pw-availability'), true);
    assert.equal(pubIds.has('gov-canonical-5w'), false);
    assert.equal(pubIds.has('announcement-upsert'), false);

    // Admin Técnico vê Log Canônico 5 W's
    const adminRec = reconcileLauncherWithCapabilities(def, makeActor({ isAdmin: true }));
    const adminIds = new Set(adminRec.config.apps.map((a) => a.id));
    assert.equal(adminIds.has('gov-canonical-5w'), true);
    assert.equal(adminIds.has('gov-activity-log'), true);
  });
});
