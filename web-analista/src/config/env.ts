import {
  DEFAULT_DPT_ROOT_ID,
  DEFAULT_DPT_SHORT_CODE,
  DEFAULT_FORM_SLUG,
  DEFAULT_INE_LOGO_SHORT_CODE,
  DEFAULT_INE_WATERMARK_SHORT_CODE,
  DEFAULT_OFICIO_CONFIG_SHORT_CODE,
  DEFAULT_OFICIO_CONFIG_TABLE_NAME,
  normalizeApiBaseUrl,
} from '@ruralidad/shared';

export interface AnalystAppEnv {
  apiBaseUrl: string;
  formSlug: string;
  dptShortCode: string;
  dptRootId: string;
  basePath: string;
  oficioConfigTableName: string;
  oficioConfigShortCode: string;
  ineLogoShortCode: string;
  ineWatermarkShortCode: string;
  ineNoRuralHeaderShortCode: string;
  bannerUrl: string;
}

const configuredApiBaseUrl =
  import.meta.env.VITE_API_BASE_URL || 'http://divulgacion.ine.gob.ve/api/v1';

/**
 * Configuración de entorno de la web de analista.
 * Nunca recorta `/api/v1` porque el proxy inverso de divulgacion.ine.gob.ve monta el backend ahí.
 */
export const appEnv: AnalystAppEnv = {
  apiBaseUrl: normalizeApiBaseUrl(configuredApiBaseUrl),
  formSlug: (import.meta.env.VITE_FORM_SLUG || DEFAULT_FORM_SLUG).trim(),
  dptShortCode: (import.meta.env.VITE_DPT_SHORT_CODE || DEFAULT_DPT_SHORT_CODE).trim(),
  dptRootId: (import.meta.env.VITE_DPT_ROOT_ID ?? DEFAULT_DPT_ROOT_ID).trim(),
  basePath: import.meta.env.BASE_URL || '/ruralidad/',
  oficioConfigTableName: (
    import.meta.env.VITE_OFICIO_CONFIG_TABLE_NAME || DEFAULT_OFICIO_CONFIG_TABLE_NAME
  ).trim(),
  oficioConfigShortCode: (
    import.meta.env.VITE_OFICIO_CONFIG_SHORT_CODE ?? DEFAULT_OFICIO_CONFIG_SHORT_CODE
  ).trim(),
  ineLogoShortCode: (
    import.meta.env.VITE_INE_LOGO_SHORT_CODE ?? DEFAULT_INE_LOGO_SHORT_CODE
  ).trim(),
  ineWatermarkShortCode: (
    import.meta.env.VITE_INE_WATERMARK_SHORT_CODE ?? DEFAULT_INE_WATERMARK_SHORT_CODE
  ).trim(),
  ineNoRuralHeaderShortCode: (
    import.meta.env.VITE_INE_NO_RURAL_HEADER_SHORT_CODE ?? 'F5ediNWDmJ'
  ).trim(),
  bannerUrl: (
    import.meta.env.VITE_BANNER_URL || 'http://divulgacion.ine.gob.ve/api/v1/i/BTLfgJ23Tt'
  ).trim(),
};
