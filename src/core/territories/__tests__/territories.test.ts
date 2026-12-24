import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { CanonicalCapabilityKey } from '../../../contracts/canonicalPublisherContract';
import {
  addDaysIso,
  buildPolygonGeoJson,
  computeDueDate,
  computeGeoBounds,
  deriveTerritoryStatus,
  diffDaysIso,
  extractGeoJsonRings,
  formatServiceYearLabel,
  isIsoDate,
  projectRingToSvg,
  renderS13Csv,
  resolveServiceYear,
  serviceYearRange,
  unprojectSvgPoint,
  validateGeoJsonPolygon,
  checkoutTerritory,
  type S13Row,
  type TerritoriesDataSource,
} from '../index';
import {
  listAllAtomicActions,
  runTerritoryApproveRequest,
  runTerritoryCheckout,
  runTerritoryListAvailable,
  runTerritoryListBoundaries,
  runTerritoryListCatalog,
  runTerritoryListNeighborhoods,
  runTerritoryMarkDoNotCall,
  runTerritoryRenderS13,
  runTerritoryRequest,
  runTerritoryUpsertBoundary,
  runTerritoryUpsertNeighborhood,
  runTerritoryUpsertTerritory,
  type ActionActorContext,
} from '../../actions';

function makeActor(overrides: Partial<ActionActorContext> = {}): ActionActorContext {
  return {
    isAdmin: false,
    actorPublisherId: 'pub-7',
    capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.mobile']),
    ...overrides,
  };
}

function makeDeps(calls: string[]): TerritoriesDataSource {
  return {
    async listAvailableRpc() {
      calls.push('listAvailable');
      return [];
    },
    async listMyRecordsRpc() {
      return [];
    },
    async requestRpc(input) {
      calls.push(`request:${input.territoryId ?? 'any'}`);
      return { id: 'rq-1', territoryId: input.territoryId ?? null, territoryNumber: null, status: 'pending' };
    },
    async listRequestsRpc() {
      return [];
    },
    async decideRequestRpc(input) {
      calls.push(`decide:${input.approve}`);
      return { id: input.requestId, status: input.approve ? 'approved' : 'rejected', recordId: 'rec-1', dueAt: '2027-03-30' };
    },
    async checkoutRpc(input) {
      calls.push(`checkout:${input.territoryId}:${input.publisherId}`);
      return { recordId: 'rec-2', territoryNumber: '12', publisherName: 'Publicador Teste', checkedOutAt: '2026-11-30', dueAt: '2027-03-30' };
    },
    async returnRpc(input) {
      return { recordId: 'rec-2', territoryNumber: '12', returnedAt: input.returnedAt ?? '2026-11-30', completed: true };
    },
    async listAddressesRpc() {
      return [];
    },
    async markDoNotCallRpc(input) {
      calls.push(`dnc:${input.territoryId}:${input.street}`);
      return { addressId: 'ad-1', doNotCall: input.doNotCall ?? true, reviewAt: '2027-11-30' };
    },
    async recordVisitRpc(input) {
      return { visitId: 'v-1', addressId: input.addressId, result: input.result, doNotCall: input.result === 'do_not_call' };
    },
    async getS13Rpc() {
      calls.push('s13');
      return {
        serviceYear: 2027,
        startDate: '2026-09-01',
        endDate: '2027-08-31',
        summary: { total: 48, available: 47, checkedOut: 1, overdue: 0, neverWorked: 40, staleOver12Months: 2 },
        rows: [],
      };
    },
    async listCatalogRpc() {
      calls.push('listCatalog');
      return [
        {
          id: 't1',
          number: '1',
          neighborhoodId: 'nb-1',
          neighborhoodName: 'Bairro Central',
          kind: 'residential',
          description: 'Quadra A até Rua B',
          mapUrl: 'https://example.invalid/map-1.png',
          tags: ['prioridade'],
          boundaryGeojson: null,
          isActive: true,
          lastWorkedAt: null,
          status: 'available',
          checkedOutAt: null,
          dueAt: null,
          lastCompletedAt: null,
          assigneeName: null,
          doNotCallCount: 0,
        },
      ];
    },
    async upsertTerritoryRpc(input) {
      calls.push(`upsertTerritory:${input.number}`);
      return {
        id: input.id ?? 't-new',
        number: input.number,
        kind: input.kind ?? 'residential',
        isActive: input.isActive ?? true,
      };
    },
    async listNeighborhoodsRpc() {
      calls.push('listNeighborhoods');
      return [{ id: 'nb-1', name: 'Bairro Central', city: 'Serra', notes: null, territoryCount: 12 }];
    },
    async upsertNeighborhoodRpc(input) {
      calls.push(`upsertNeighborhood:${input.name}`);
      return {
        id: input.id ?? 'nb-new',
        name: input.name,
        city: input.city ?? null,
        notes: input.notes ?? null,
      };
    },
    async listBoundariesRpc() {
      calls.push('listBoundaries');
      return [];
    },
    async upsertBoundaryRpc(input) {
      calls.push(`upsertBoundary:${input.name}`);
      return {
        id: input.id ?? 'cb-new',
        name: input.name,
        isActive: input.isActive ?? true,
      };
    },
  };
}

describe('Onda 3 · M7 — Territórios S-13 (regras puras)', () => {
  it('calcula prazo padrão de 120 dias, status derivado e datas ISO', () => {
    assert.equal(computeDueDate('2026-11-30'), '2027-03-30');
    assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
    assert.equal(diffDaysIso('2026-11-30', '2027-03-30'), 120);
    assert.equal(isIsoDate('2026-02-30'), false);
    assert.equal(isIsoDate('2026-11-30'), true);

    assert.equal(deriveTerritoryStatus(null, '2026-11-30'), 'available');
    assert.equal(deriveTerritoryStatus({ dueAt: '2026-12-10' }, '2026-11-30'), 'checked_out');
    assert.equal(deriveTerritoryStatus({ dueAt: '2026-11-29' }, '2026-11-30'), 'overdue');
    assert.equal(deriveTerritoryStatus({ dueAt: '2026-11-30' }, '2026-11-30'), 'checked_out');
  });

  it('resolve o ano de serviço (setembro → agosto)', () => {
    assert.equal(resolveServiceYear('2026-08-31'), 2026);
    assert.equal(resolveServiceYear('2026-09-01'), 2027);
    assert.equal(resolveServiceYear('2026-11-30'), 2027);
    assert.deepEqual(serviceYearRange(2027), { startDate: '2026-09-01', endDate: '2027-08-31' });
    assert.equal(formatServiceYearLabel(2027), '2026/2027');
  });

  it('renderiza o Registro S-13 em CSV com escaping determinístico', () => {
    const rows: S13Row[] = [
      {
        territoryId: 't1',
        number: '1',
        neighborhoodName: 'Centro; Norte',
        lastCompletedBeforeYear: null,
        assignments: [
          {
            recordId: 'r1',
            publisherId: 'p1',
            publisherName: 'Fulano "Teste"',
            checkedOutAt: '2026-10-01',
            dueAt: '2027-01-29',
            returnedAt: null,
            completed: false,
            isCampaign: false,
          },
        ],
      },
      { territoryId: 't2', number: '2', neighborhoodName: null, lastCompletedBeforeYear: null, assignments: [] },
    ];
    const csv = renderS13Csv(rows);
    const lines = csv.trimEnd().split('\r\n');
    assert.equal(lines.length, 3);
    assert.match(lines[1], /^1;"Centro; Norte";"Fulano ""Teste""";2026-10-01;2027-01-29;;Não;Não$/);
    assert.equal(lines[2], '2;;;;;;;');
  });

  it('valida entrada do serviço antes de chamar a RPC', async () => {
    const calls: string[] = [];
    const deps = makeDeps(calls);
    const bad = await checkoutTerritory({ territoryId: 't', publisherId: 'p', checkedOutAt: '30/11/2026' }, deps);
    assert.equal(bad.ok, false);
    const badDays = await checkoutTerritory({ territoryId: 't', publisherId: 'p', dueDays: 999 }, deps);
    assert.equal(badDays.ok, false);
    assert.equal(calls.length, 0);
  });
});

describe('Onda 3 · M7 & Fase 5 — Portão DAV de Territórios', () => {
  it('catálogo DAV expõe as 17 micro-funções de territórios com capabilities corretas', () => {
    const territory = listAllAtomicActions().filter((a) => a.actionId.startsWith('territory.'));
    assert.equal(territory.length, 17);
    const byId = new Map(territory.map((a) => [a.actionId, a]));
    assert.equal(byId.get('territory.checkout')?.requiredCapability, 'territories.manage');
    assert.equal(byId.get('territory.approveRequest')?.requiredCapability, 'territories.manage');
    assert.equal(byId.get('territory.renderS13')?.requiredCapability, 'territories.manage');
    assert.equal(byId.get('territory.request')?.requiredCapability, 'territories.request');
    assert.equal(byId.get('territory.return')?.requiredCapability, 'self');
    assert.equal(byId.get('territory.renderS13')?.kind, 'document');
    assert.equal(byId.get('territory.listCatalog')?.requiredCapability, 'territories.view');
    assert.equal(byId.get('territory.upsertTerritory')?.requiredCapability, 'territories.manage');
    assert.equal(byId.get('territory.listNeighborhoods')?.requiredCapability, 'territories.view');
    assert.equal(byId.get('territory.upsertNeighborhood')?.requiredCapability, 'territories.manage');
    assert.equal(byId.get('territory.listBoundaries')?.requiredCapability, 'territories.view');
    assert.equal(byId.get('territory.upsertBoundary')?.requiredCapability, 'territories.manage');
  });

  it('publicador comum vê territórios, mas é bloqueado em solicitar, designar, decidir e S-13 (regra universal fail-closed)', async () => {
    const calls: string[] = [];
    const deps = makeDeps(calls);
    const pub = makeActor();

    const list = await runTerritoryListAvailable({}, pub, { shell: 'mobile' }, deps);
    assert.equal(list.ok, true);

    const reqBlocked = await runTerritoryRequest(
      { territoryId: 't1', notes: 'Tentativa sem autorização' },
      pub,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(reqBlocked.ok, false);
    assert.equal(reqBlocked.deniedAtLevel, 'capability');

    const leader = makeActor({
      capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.mobile', 'territories.request']),
    });
    const reqAllowed = await runTerritoryRequest(
      { territoryId: 't1', notes: 'Saída de campo sábado' },
      leader,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(reqAllowed.ok, true);

    const checkout = await runTerritoryCheckout(
      { territoryId: 't1', publisherId: 'p1' },
      pub,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(checkout.ok, false);
    assert.equal(checkout.deniedAtLevel, 'capability');

    const decide = await runTerritoryApproveRequest(
      { requestId: 'rq-1', approve: true },
      pub,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(decide.ok, false);

    const s13 = await runTerritoryRenderS13({}, pub, { shell: 'mobile' }, deps);
    assert.equal(s13.ok, false);
    assert.equal(s13.deniedAtLevel, 'capability');
    assert.deepEqual(calls, ['listAvailable', 'request:t1']);
  });

  it('Servo de Territórios designa com confirmação obrigatória e gera S-13', async () => {
    const calls: string[] = [];
    const deps = makeDeps(calls);
    const servant = makeActor({
      capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.mobile', 'territories.manage', 'territories.view']),
    });

    const noConfirm = await runTerritoryCheckout({ territoryId: 't1', publisherId: 'p1' }, servant, { shell: 'mobile' }, deps);
    assert.equal(noConfirm.ok, false);
    assert.equal(noConfirm.deniedAtLevel, 'confirmation');

    const ok = await runTerritoryCheckout(
      { territoryId: 't1', publisherId: 'p1' },
      servant,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(ok.ok, true);
    assert.equal(ok.data?.dueAt, '2027-03-30');

    const s13 = await runTerritoryRenderS13({}, servant, { shell: 'mobile' }, deps);
    assert.equal(s13.ok, true);
    assert.equal(s13.data?.filename, 's13-registro-territorios-2027.csv');
    assert.deepEqual(calls, ['checkout:t1:p1', 's13']);
  });

  it('sem governance.ui.mobile, até consultas são barradas no Nível 1', async () => {
    const calls: string[] = [];
    const res = await runTerritoryListAvailable(
      {},
      makeActor({ capabilities: new Set<CanonicalCapabilityKey>(['territories.manage']) }),
      { shell: 'mobile' },
      makeDeps(calls)
    );
    assert.equal(res.ok, false);
    assert.equal(res.deniedAtLevel, 'ui_gate');
    assert.equal(calls.length, 0);
  });

  it('marcar "Não Visitar" exige confirmação humana', async () => {
    const calls: string[] = [];
    const deps = makeDeps(calls);
    const pub = makeActor();
    const denied = await runTerritoryMarkDoNotCall({ territoryId: 't1', street: 'Rua A' }, pub, { shell: 'mobile' }, deps);
    assert.equal(denied.deniedAtLevel, 'confirmation');
    const ok = await runTerritoryMarkDoNotCall(
      { territoryId: 't1', street: 'Rua A' },
      pub,
      { shell: 'mobile', confirmed: true },
      deps
    );
    assert.equal(ok.ok, true);
    assert.deepEqual(calls, ['dnc:t1:Rua A']);
  });

  it('Fase 5: utilitários GeoJSON validam, projetam e invertem polígonos ($0 API)', () => {
    const poly = buildPolygonGeoJson([
      [-40.2, -20.13],
      [-40.19, -20.13],
      [-40.19, -20.14],
      [-40.2, -20.14],
    ]);
    assert.equal(validateGeoJsonPolygon(poly).valid, true);
    assert.equal(validateGeoJsonPolygon({ type: 'Point', coordinates: [0, 0] }).valid, false);
    const rings = extractGeoJsonRings({ type: 'Feature', geometry: poly, properties: {} });
    assert.equal(rings.length, 1);
    assert.equal(rings[0].length, 5); // fechado automaticamente
    const bounds = computeGeoBounds(rings);
    assert.ok(bounds !== null);
    const projected = projectRingToSvg(rings[0], bounds!, 640, 420, 28);
    assert.match(projected.svgPath, /^M.*Z$/);
    const [lng, lat] = unprojectSvgPoint(projected.points[0].x, projected.points[0].y, bounds!, 640, 420, 28);
    assert.ok(Math.abs(lng - -40.2) < 0.001);
    assert.ok(Math.abs(lat - -20.13) < 0.001);
  });

  it('Fase 5: CRUD de territórios, bairros e limites GeoJSON aplica portão DAV, confirmação e validação', async () => {
    const calls: string[] = [];
    const deps = makeDeps(calls);
    const pub = makeActor();
    const servant = makeActor({
      capabilities: new Set<CanonicalCapabilityKey>(['governance.ui.desktop_suite', 'territories.view', 'territories.manage']),
    });

    // Publicador sem territories.view é bloqueado fail-closed
    const deniedCat = await runTerritoryListCatalog({}, pub, { shell: 'mobile' }, deps);
    assert.equal(deniedCat.ok, false);
    assert.equal(deniedCat.deniedAtLevel, 'capability');

    // Servo consulta catálogo, bairros e limites
    const cat = await runTerritoryListCatalog({}, servant, { shell: 'desktop_suite' }, deps);
    assert.equal(cat.ok, true);
    assert.equal(cat.data?.length, 1);

    const nbs = await runTerritoryListNeighborhoods({}, servant, { shell: 'desktop_suite' }, deps);
    assert.equal(nbs.ok, true);
    assert.equal(nbs.data?.length, 1);

    const bds = await runTerritoryListBoundaries({}, servant, { shell: 'desktop_suite' }, deps);
    assert.equal(bds.ok, true);

    // Mutações exigem confirmação
    const noConf = await runTerritoryUpsertNeighborhood({ name: 'Parque Residencial' }, servant, { shell: 'desktop_suite' }, deps);
    assert.equal(noConf.ok, false);
    assert.equal(noConf.deniedAtLevel, 'confirmation');

    const nbOk = await runTerritoryUpsertNeighborhood(
      { name: 'Parque Residencial', city: 'Serra' },
      servant,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(nbOk.ok, true);

    // GeoJSON inválido é rejeitado pelo serviço antes da RPC
    const badGeo = await runTerritoryUpsertBoundary(
      { name: 'Limite', geojson: { type: 'Invalid' } },
      servant,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(badGeo.ok, false);

    const validGeo = buildPolygonGeoJson([
      [-40.2, -20.13],
      [-40.18, -20.13],
      [-40.18, -20.15],
    ]);
    const okGeo = await runTerritoryUpsertBoundary(
      { name: 'Limite Principal', geojson: validGeo },
      servant,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(okGeo.ok, true);

    const okTer = await runTerritoryUpsertTerritory(
      { number: '49', neighborhoodId: 'nb-1', tags: ['comercial'], boundaryGeojson: validGeo },
      servant,
      { shell: 'desktop_suite', confirmed: true },
      deps
    );
    assert.equal(okTer.ok, true);
    assert.deepEqual(calls, [
      'listCatalog',
      'listNeighborhoods',
      'listBoundaries',
      'upsertNeighborhood:Parque Residencial',
      'upsertBoundary:Limite Principal',
      'upsertTerritory:49',
    ]);
  });
});

describe('Fronteira Arquitetural de src/core/territories (Onda 3 · M7)', () => {
  const dir = path.resolve(process.cwd(), 'src', 'core', 'territories');
  const files = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.tsx?$/.test(e.name))
    .map((e) => path.join(dir, e.name));

  it('nunca importa UI nem serviços do motor legado M-0…M-12', () => {
    assert.ok(files.length >= 5);
    const forbidden = [
      /components\//,
      /features\//,
      /eligibilityService/,
      /unifiedRotationService/,
      /workbookAssignmentService/,
      /agentActionService/,
      /zapiOrchestrator/,
    ];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const rx of forbidden) {
        assert.equal(rx.test(content), false, `Violação de fronteira em ${path.basename(file)}: ${rx}`);
      }
    }
  });

  it('mantém vocabulário 100% neutro no código e nas migrations da Onda 3', () => {
    const migDir = path.resolve(process.cwd(), 'supabase', 'migrations');
    const migs = [
      '20261130035000_fix_assert_capability_scope_o1b_o2.sql',
      '20261130040000_o3_territories_s13_and_rls_closure.sql',
      '20261203051500_p5_territories_crud_neighborhoods_tags_geojson_card.sql',
    ].map((m) => path.join(migDir, m));
    const forbidden = [
      new RegExp('hour' + 'glass', 'i'),
      new RegExp('hg' + '-sync', 'i'),
      new RegExp('hg' + '_id', 'i'),
    ];
    for (const file of [...files, ...migs].filter((f) => fs.existsSync(f))) {
      const content = fs.readFileSync(file, 'utf-8');
      for (const rx of forbidden) {
        assert.equal(rx.test(content), false, `Termo externo proibido em ${path.basename(file)}`);
      }
    }
  });
});
