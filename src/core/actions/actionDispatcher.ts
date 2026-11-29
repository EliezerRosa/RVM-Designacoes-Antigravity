/**
 * Dispatcher Determinístico de Micro-Funções Atômicas (`src/core/actions/actionDispatcher.ts`).
 *
 * Única porta de execução (Invariante V-7): valida Nível 1 (UI Gate) + Nível 2
 * (Capability + Escopo) + confirmação humana obrigatória antes de invocar qualquer
 * handler/RPC de mutação. Fail-closed.
 */

import { getAtomicActionSpec } from './actionRegistry';
import { evaluateActionAccess } from './visibilityResolver';
import type {
    ActionActorContext,
    ActionExecutionOptions,
    ActionExecutionResult,
} from './types';

export type AtomicActionHandler<TInput, TData> = (
    input: TInput,
    actor: ActionActorContext
) => Promise<{ ok: boolean; data?: TData; error?: string; warnings?: string[] }>;

export async function executeAtomicAction<TInput, TData>(
    actionId: string,
    input: TInput,
    actor: ActionActorContext,
    handler: AtomicActionHandler<TInput, TData>,
    options: ActionExecutionOptions = {}
): Promise<ActionExecutionResult<TData>> {
    const spec = getAtomicActionSpec(actionId);
    if (!spec) {
        return {
            ok: false,
            actionId,
            deniedAtLevel: 'unknown_action',
            error: `Micro-função atômica "${actionId}" não catalogada.`,
        };
    }

    const decision = evaluateActionAccess(actionId, actor, {
        shell: options.shell,
        target: options.target,
    });

    if (!decision.allowed) {
        return {
            ok: false,
            actionId,
            deniedAtLevel: decision.deniedAtLevel,
            error: decision.reason || 'Operação não autorizada.',
        };
    }

    if (spec.requiresConfirmation && options.confirmed !== true) {
        return {
            ok: false,
            actionId,
            deniedAtLevel: 'confirmation',
            error: `A operação "${spec.title}" exige confirmação explícita antes de ser gravada.`,
        };
    }

    try {
        const res = await handler(input, actor);
        return {
            ok: res.ok,
            actionId,
            data: res.data,
            error: res.error,
            warnings: res.warnings,
        };
    } catch (err) {
        return {
            ok: false,
            actionId,
            error: err instanceof Error ? err.message : String(err),
        };
    }
}
