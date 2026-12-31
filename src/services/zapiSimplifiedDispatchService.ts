/**
 * zapiSimplifiedDispatchService.ts
 * 
 * Serviço desacoplado para despacho Z-API respeitando a bifurcação emergencial:
 * - Fluxo CLASSIC_FULL: Estudante + Ajudante FSM e Leitura da Bíblia (envio completo com botões interativos e resumo).
 * - Fluxo SIMPLIFIED_EXTERNAL_APP: Partes individuais com 1 titular (envia imagem S-89 + 1 único botão para app externo oficial).
 * 
 * Código 100% neutro: URL e rótulo do botão são carregados dinamicamente de app_settings ('external_app_link_config').
 */

import { supabase } from '../lib/supabase';
import { zapiOrchestrator } from './zapiOrchestrator';
import type { DispatchType } from './zapiOrchestrator';
import {
  classifyAssignmentDispatchFlow,
  DEFAULT_EXTERNAL_APP_CONFIG
} from '../core/dispatch/assignmentDispatchClassifier';
import type {
  AssignmentDispatchFlow,
  AssignmentDispatchInput,
  ExternalAppLinkConfig
} from '../core/dispatch/assignmentDispatchClassifier';

export interface DispatchS89Params {
  partId: string;
  phone: string;
  content: string;
  imageBase64: string;
  partInfo: AssignmentDispatchInput;
  idempotencyType?: DispatchType;
  availabilityUrl?: string;
  publisherId?: string;
  options?: { canInvertTitularToHelper?: boolean; strictRecovery?: boolean; alreadyConfirmed?: boolean };
}

export interface DispatchS89Result {
  success: boolean;
  completeDelivery?: boolean;
  definitelyNotSent?: boolean;
  skipped?: boolean;
  flow: AssignmentDispatchFlow;
  messageId?: string;
  error?: string;
}

const NATIVE_APP_TAB_HINT =
  '📱 _Ao abrir o aplicativo, toque na aba *Designações* na barra inferior para confirmar._';

function appendNativeAppTabHint(content: string): string {
  const trimmed = String(content || '').trimEnd();
  if (!trimmed) return NATIVE_APP_TAB_HINT;
  if (/aba \*?Designações\*?/i.test(trimmed)) return trimmed;
  return `${trimmed}\n\n${NATIVE_APP_TAB_HINT}`;
}

export class ZapiSimplifiedDispatchService {
  private cachedConfig: ExternalAppLinkConfig | null = null;
  private configFetchedAt = 0;
  private readonly CACHE_TTL_MS = 60 * 1000; // 1 minuto de cache em memória

  /**
   * Obtém a configuração do botão do app externo a partir de app_settings.
   * Totalmente neutro e seguro.
   */
  async getExternalAppConfig(): Promise<ExternalAppLinkConfig> {
    const now = Date.now();
    if (this.cachedConfig && (now - this.configFetchedAt < this.CACHE_TTL_MS)) {
      return this.cachedConfig;
    }

    try {
      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'external_app_link_config')
        .maybeSingle();

      if (!error && data?.value && typeof data.value === 'object') {
        const val = data.value as Record<string, unknown>;
        this.cachedConfig = {
          buttonText: String(val.buttonText || val.button_text || DEFAULT_EXTERNAL_APP_CONFIG.buttonText),
          url: String(val.url || val.app_url || DEFAULT_EXTERNAL_APP_CONFIG.url)
        };
        this.configFetchedAt = now;
        return this.cachedConfig;
      }
    } catch (err) {
      console.warn('[ZapiSimplifiedDispatchService] Falha ao carregar external_app_link_config:', err);
    }

    return DEFAULT_EXTERNAL_APP_CONFIG;
  }

  /**
   * Constrói a URL final resolvendo placeholders contextuais do publicador em foco:
   * Suporta {{publisherId}}, {{publisher_id}}, {{phone}}, {{partId}}, {{part_id}}.
   */
  buildResolvedAppUrl(templateUrl: string, params: DispatchS89Params): string {
    if (!templateUrl) return templateUrl;
    
    const cleanPhone = (params.phone || '').replace(/\D/g, '');
    const pubId = params.publisherId || '';
    const partId = params.partId || '';

    return templateUrl
      .replace(/\{\{\s*(publisherId|publisher_id)\s*\}\}/gi, encodeURIComponent(pubId))
      .replace(/\{\{\s*phone\s*\}\}/gi, encodeURIComponent(cleanPhone))
      .replace(/\{\{\s*(partId|part_id)\s*\}\}/gi, encodeURIComponent(partId));
  }

  /**
   * Despacha o S-89 direcionando para o fluxo correto de acordo com a classificação da parte.
   */
  async dispatchS89(params: DispatchS89Params): Promise<DispatchS89Result> {
    const flow = classifyAssignmentDispatchFlow(params.partInfo);

    if (flow === 'CLASSIC_FULL') {
      // Fluxo A: Mantém 100% igual a hoje
      const res = await zapiOrchestrator.sendS89Direct(
        params.partId,
        params.phone,
        params.content,
        params.imageBase64,
        params.idempotencyType || 'PUBLICACAO_S89',
        params.availabilityUrl,
        params.publisherId,
        params.options
      );

      return {
        success: res.success,
        completeDelivery: res.completeDelivery,
        definitelyNotSent: res.definitelyNotSent,
        skipped: res.skipped,
        flow: 'CLASSIC_FULL',
        messageId: res.messageId,
        error: res.error
      };
    }

    // Fluxo B: SIMPLIFIED_EXTERNAL_APP
    return this.dispatchSimplifiedS89(params);
  }

  /**
   * Executa o envio simplificado:
   * 1. Imagem PNG do S-89
   * 2. Mensagem com apenas 1 botão URL direcionando para o app oficial externo
   */
  private async dispatchSimplifiedS89(params: DispatchS89Params): Promise<DispatchS89Result> {
    const logType = params.idempotencyType || 'PUBLICACAO_S89';
    if (params.idempotencyType && await zapiOrchestrator.hasBeenDispatched(params.partId, params.idempotencyType)) {
      return { success: true, skipped: true, flow: 'SIMPLIFIED_EXTERNAL_APP' };
    }

    // 1. Envia a imagem do S-89
    const imgRes = await zapiOrchestrator.sendImageDirect(params.phone, params.imageBase64, '');
    console.log('[ZapiSimplifiedDispatchService] Resultado envio imagem S-89 simplificado:', imgRes);
    if (params.options?.strictRecovery && (!imgRes.success || !imgRes.messageId)) {
      return { success: false, completeDelivery: false, definitelyNotSent: !imgRes.success && imgRes.definitelyNotSent === true, flow: 'SIMPLIFIED_EXTERNAL_APP', error: imgRes.error };
    }

    if (imgRes.success && imgRes.messageId) {
      await zapiOrchestrator.logDispatch(
        params.partId,
        logType,
        params.phone,
        'SUCCESS',
        imgRes.messageId,
        params.publisherId
      );
    }

    // 2. Carrega a configuração dinâmica do botão do app externo
    const appConfig = await this.getExternalAppConfig();
    const resolvedUrl = this.buildResolvedAppUrl(appConfig.url, params);

    const singleButton = [
      {
        id: `OPEN_APP:${params.partId}`,
        type: 'URL' as const,
        label: appConfig.buttonText,
        url: resolvedUrl
      }
    ];

    // 3. Envia o texto da designação acompanhado estritamente de 1 botão de URL + orientação da aba
    const guidedContent = appendNativeAppTabHint(params.content);
    let msgRes = await zapiOrchestrator.sendButtonActionsDirect(params.phone, guidedContent, singleButton);

    const messageDefinitelyNotSent = msgRes.definitelyNotSent === true;
    if (!msgRes.success && !messageDefinitelyNotSent && !params.options?.strictRecovery) {
      console.warn('[ZapiSimplifiedDispatchService] Falha em sendButtonActionsDirect simplificado, tentando texto com link:', msgRes.error);
      const textWithLink = `${guidedContent}\n\n👉 *${appConfig.buttonText}:*\n${resolvedUrl}`;
      msgRes = await zapiOrchestrator.sendTextDirect(params.phone, textWithLink);
    }

    const effectiveSuccess = imgRes.success || msgRes.success;
    const mainMessageId = msgRes.messageId || imgRes.messageId;

    await zapiOrchestrator.logDispatch(
      params.partId,
      logType,
      params.phone,
      effectiveSuccess ? 'SUCCESS' : 'ERROR: ' + (msgRes.error || imgRes.error || 'falha no envio'),
      mainMessageId,
      params.publisherId
    );

    return {
      success: effectiveSuccess,
      completeDelivery: imgRes.success && msgRes.success && (!params.options?.strictRecovery || (!!imgRes.messageId && !!msgRes.messageId)),
      definitelyNotSent: imgRes.definitelyNotSent === true && messageDefinitelyNotSent,
      flow: 'SIMPLIFIED_EXTERNAL_APP',
      messageId: mainMessageId,
      error: effectiveSuccess ? undefined : (msgRes.error || imgRes.error)
    };
  }
}

export const zapiSimplifiedDispatchService = new ZapiSimplifiedDispatchService();
