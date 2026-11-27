import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  DEFAULT_DPT_ROOT_ID,
  DEFAULT_DPT_SHORT_CODE,
  DEFAULT_FORM_SLUG,
} from '@ruralidad/shared';
import { RuralidadFormApp, type PluginMountConfig } from './components/RuralidadFormApp';
import pluginStyles from './styles/plugin.css?inline';

const DEFAULT_CONFIG: PluginMountConfig = {
  apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
  formSlug: DEFAULT_FORM_SLUG,
  dptShortCode: DEFAULT_DPT_SHORT_CODE,
  dptRootId: DEFAULT_DPT_ROOT_ID,
};

function parseMountConfig(element: Element): PluginMountConfig {
  const raw = element.getAttribute('data-config');
  if (!raw) return DEFAULT_CONFIG;
  try {
    const parsed = JSON.parse(raw) as Partial<PluginMountConfig>;
    return {
      apiBaseUrl: (parsed.apiBaseUrl || DEFAULT_CONFIG.apiBaseUrl).trim(),
      formSlug: (parsed.formSlug || DEFAULT_CONFIG.formSlug).trim(),
      dptShortCode: (parsed.dptShortCode || DEFAULT_CONFIG.dptShortCode).trim(),
      dptRootId: parsed.dptRootId !== undefined ? String(parsed.dptRootId).trim() : DEFAULT_CONFIG.dptRootId,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

/**
 * Monta cada instancia de `[ruralidad_solicitud]` dentro de un Shadow DOM abierto
 * con la hoja de estilos compilada inyectada internamente para blindar el diseño
 * frente a cualquier tema o maquetador de WordPress.
 */
function mountAllWidgets(): void {
  const containers = document.querySelectorAll('.ruralidad-solicitud-mount');
  containers.forEach((host) => {
    if (host.getAttribute('data-ruralidad-mounted') === 'true') return;
    host.setAttribute('data-ruralidad-mounted', 'true');

    const config = parseMountConfig(host);
    const shadow = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '';

    const styleTag = document.createElement('style');
    styleTag.textContent = pluginStyles;
    shadow.appendChild(styleTag);

    const appMount = document.createElement('div');
    appMount.className = 'rur-host';
    shadow.appendChild(appMount);

    createRoot(appMount).render(
      <StrictMode>
        <RuralidadFormApp config={config} />
      </StrictMode>
    );
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountAllWidgets);
} else {
  mountAllWidgets();
}
