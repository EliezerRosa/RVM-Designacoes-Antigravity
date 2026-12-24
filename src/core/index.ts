/**
 * Barrel Canônico do Núcleo Neutro do RVM (`src/core/index.ts`).
 *
 * Expõe exclusivamente os 7 bounded contexts puros (DAV + M0–M7) e o contrato canônico
 * neutro para consumo uniforme pelas 4 UIs (Invariantes V-6, V-7 e V-8), sem acoplar
 * componentes da UI 1 ou o motor legado M-0…M-12.
 */

export * from '../contracts/canonicalPublisherContract';
export * as coreActions from './actions';
export * as coreDirectory from './directory';
export * as coreSecretariat from './secretariat';
export * as coreSchedules from './schedules';
export * as coreTerritories from './territories';
export * as coreLifecycle from './lifecycle';
export * as coreMessaging from './messaging';
export * as coreHumanizePt from './humanizePt';
