-- ============================================================================
-- Migration: 20261218203000_external_app_link_config.sql
-- Descrição: Configuração neutra do link do botão do app externo para partes individuais
--            (direcionando à aba de designações do publicador em foco via placeholder)
-- ============================================================================

INSERT INTO app_settings (key, value, description)
VALUES (
    'external_app_link_config',
    jsonb_build_object(
        'buttonText', 'Abrir Designações',
        'url', 'https://app.hourglass-app.com/'
    ),
    'Configuração neutra do botão que abre o app externo para partes individuais com 1 titular (suporta {{publisher_id}}, {{phone}}, {{part_id}})'
)
ON CONFLICT (key) DO NOTHING;
